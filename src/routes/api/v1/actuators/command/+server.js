import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

export async function POST({ request, locals }) {
	if (!locals.user) {
		return json(
			{ error: 'Nicht angemeldet.' },
			{ status: 401 }
		);
	}

	if (locals.user.role !== 'admin') {
		return json(
			{ error: 'Keine Berechtigung.' },
			{ status: 403 }
		);
	}

	let command;

	try {
		command = await request.json();
	} catch {
		return json(
			{ error: 'Ungültige Anfrage.' },
			{ status: 400 }
		);
	}

	if (!command || !command.component || !command.action) {
		return json(
			{ error: 'Komponente und Aktion fehlen.' },
			{ status: 400 }
		);
	}

	const allowedCommands = {
		mode: ['auto', 'manual'],
		light: ['on', 'off', 'set_power'],
		fan: ['on', 'off', 'set_power'],
		heater: ['on', 'off', 'set_power'],
		water: ['on', 'off', 'start'],
		nutrient: ['on', 'off', 'start'],
		estop: ['activate', 'deactivate']
	};

	const { component, action } = command;

	if (
		!Object.hasOwn(allowedCommands, component) ||
		!allowedCommands[component].includes(action)
	) {
		return json(
			{ error: 'Ungültige Komponente oder Aktion.' },
			{ status: 400 }
		);
	}

	let value = null;

	// Prozentwerte überprüfen
	if (action === 'set_power') {
		value = command.value;

		if (
			typeof value !== 'number' ||
			!Number.isFinite(value) ||
			value < 0 ||
			value > 100
		) {
			return json(
				{ error: 'Leistung muss zwischen 0 und 100 % liegen.' },
				{ status: 400 }
			);
		}
	}

	// Pumpenlaufzeit überprüfen
	if (action === 'start') {
		value = command.value;

		if (
			typeof value !== 'number' ||
			!Number.isInteger(value) ||
			value <= 0 ||
			value > 60
		) {
			return json(
				{ error: 'Ungültige Pumpenlaufzeit.' },
				{ status: 400 }
			);
		}
	}

	const connection = await db.getConnection();

	try {
		await connection.beginTransaction();

		// Ausschließlich das Testgerät verwenden
		const [devices] = await connection.execute(
			`SELECT id, software_estop_active
			 FROM devices
			 WHERE device_code = ?
			 FOR UPDATE`,
			['biobox-sim-01']
		);

		if (devices.length === 0) {
			await connection.rollback();

			return json(
				{ error: 'Testgerät wurde nicht gefunden.' },
				{ status: 404 }
			);
		}

		const device = devices[0];

		// Letzten gemeldeten Hardwarezustand laden
		const [states] = await connection.execute(
			`SELECT estop_active
			 FROM actuator_states
			 WHERE device_id = ?
			 ORDER BY reported_at DESC
			 LIMIT 1`,
			[device.id]
		);

		const hardwareEstop =
			Number(states[0]?.estop_active) === 1;

		let softwareEstop =
			Number(device.software_estop_active) === 1;

		// Normale Befehle bei aktivem Not-Aus blockieren
		if (
			component !== 'estop' &&
			(softwareEstop || hardwareEstop)
		) {
			await connection.rollback();

			return json(
				{
					error: 'Not-Aus ist aktiv. Steuerung gesperrt.',
					code: 'ESTOP_ACTIVE'
				},
				{ status: 409 }
			);
		}

		// Software Not-Aus aktivieren oder deaktivieren
		if (component === 'estop') {
			const activate = action === 'activate';

			// Hardware-Not-Aus kann nicht über die Website aufgehoben werden
			if (!activate && hardwareEstop) {
				await connection.rollback();

				return json(
					{
						error: 'Hardware-Not-Aus ist weiterhin aktiv.',
						code: 'HARDWARE_ESTOP_ACTIVE'
					},
					{ status: 409 }
				);
			}

			await connection.execute(
				`UPDATE devices
				 SET software_estop_active = ?
				 WHERE id = ?`,
				[activate ? 1 : 0, device.id]
			);

			softwareEstop = activate;
		}

		// Testbefehl im Steuerungsprotokoll speichern
		const [result] = await connection.execute(
			`INSERT INTO actuator_commands (
				device_id,
				user_id,
				component,
				action,
				value,
				status,
				created_at,
				expires_at
			)
			VALUES (
				?, ?, ?, ?, ?, 'cancelled',
				UTC_TIMESTAMP(3),
				UTC_TIMESTAMP(3)
			)`,
			[
				device.id,
				locals.user.id,
				component,
				action,
				value
			]
		);

		await connection.commit();

		let message = 'Testbefehl wurde gespeichert.';

		if (component === 'estop') {
			message = softwareEstop
				? 'Software Not-Aus wurde aktiviert.'
				: 'Software Not-Aus wurde deaktiviert.';
		}

		return json(
			{
				message,
				command_id: result.insertId,
				component,
				action,
				value,
				status: 'cancelled',
				software_estop_active: softwareEstop,
				hardware_estop_active: hardwareEstop,
				estop_active: softwareEstop || hardwareEstop,
				test_only: true
			},
			{ status: 201 }
		);

	} catch (error) {
		await connection.rollback();

		console.error('Fehler bei der Aktorsteuerung:', error);

		return json(
			{ error: 'Befehl konnte nicht gespeichert werden.' },
			{ status: 500 }
		);

	} finally {
		connection.release();
	}
}