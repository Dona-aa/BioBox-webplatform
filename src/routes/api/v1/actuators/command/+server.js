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
		nutrient: ['on', 'off', 'start']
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

	// Pumpenlaufzeit in Sekunden überprüfen
	if (action === 'start') {
		value = command.value;

		if (
			typeof value !== 'number' ||
			!Number.isInteger(value) ||
			value <= 0
		) {
			return json(
				{ error: 'Ungültige Pumpenlaufzeit.' },
				{ status: 400 }
			);
		}
	}

	// Ausschließlich das Testgerät verwenden
	const [devices] = await db.execute(
		`SELECT id
		 FROM devices
		 WHERE device_code = ?`,
		['biobox-sim-01']
	);

	if (devices.length === 0) {
		return json(
			{ error: 'Testgerät wurde nicht gefunden.' },
			{ status: 404 }
		);
	}

	// Testbefehl in der Datenbank speichern
	const [result] = await db.execute(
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
			devices[0].id,
			locals.user.id,
			component,
			action,
			value
		]
	);

	return json(
		{
			message: 'Testbefehl wurde gespeichert.',
			command_id: result.insertId,
			component,
			action,
			value,
			status: 'cancelled',
			test_only: true
		},
		{ status: 201 }
	);
}