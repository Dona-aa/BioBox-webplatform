import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

const deviceCode = 'biobox-sim-01';
const day = 86400;

// Eingaben überprüfen
function validateSchedule(data) {
	if (!data) {
		return 'Ungültige Anfrage.';
	}

	if (!['light', 'water', 'nutrient'].includes(data.component)) {
		return 'Ungültige Komponente.';
	}

	if (
		typeof data.start_time !== 'string' ||
		!/^([01]\d|2[0-3]):[0-5]\d$/.test(data.start_time)
	) {
		return 'Ungültige Startzeit.';
	}

	const maxDuration = data.component === 'light' ? day : 60;

	if (
		!Number.isInteger(data.duration_seconds) ||
		data.duration_seconds <= 0 ||
		data.duration_seconds > maxDuration
	) {
		return 'Ungültige Laufzeit.';
	}

	if (data.component === 'light') {
		if (
			!Number.isInteger(data.power_pct) ||
			data.power_pct < 1 ||
			data.power_pct > 100
		) {
			return 'Ungültige Leistung.';
		}
	}

	return null;
}

// Zeitfenster in Sekunden berechnen
// Zeitpläne über Mitternacht werden aufgeteilt
function intervals(schedule) {
	const [h, m, s = 0] = schedule.start_time.split(':').map(Number);

	const start = h * 3600 + m * 60 + s;
	const end = start + Number(schedule.duration_seconds);

	if (end <= day) {
		return [[start, end]];
	}

	return [
		[start, day],
		[0, end - day]
	];
}

// Überschneidungen überprüfen
function overlaps(a, b) {
	return intervals(a).some(([startA, endA]) =>
		intervals(b).some(([startB, endB]) =>
			startA < endB && startB < endA
		)
	);
}

// Konflikt mit einem aktiven Zeitplan suchen
async function findConflict(
	connection,
	deviceId,
	schedule,
	excludeId = null
) {
	const [rows] = await connection.execute(
		`SELECT id, component, start_time, duration_seconds
		 FROM control_schedules
		 WHERE device_id = ?
		 AND component = ?
		 AND is_active = 1`,
		[deviceId, schedule.component]
	);

	return rows.find(row =>
		Number(row.id) !== excludeId &&
		overlaps(schedule, row)
	);
}

// Fehlermeldung bei einem Zeitplankonflikt
function conflictResponse(conflict) {
	return json({
		error: 'Zeitplan überschneidet sich mit einem aktiven Zeitplan.',
		code: 'SCHEDULE_CONFLICT',
		conflict_id: conflict.id
	}, {
		status: 409
	});
}

// Datenbanktransaktion
// Verhindert Konflikte bei gleichzeitigen Anfragen
async function withDeviceTransaction(operation) {
	const connection = await db.getConnection();

	try {
		await connection.beginTransaction();

		const [devices] = await connection.execute(
			`SELECT id
			 FROM devices
			 WHERE device_code = ?
			 FOR UPDATE`,
			[deviceCode]
		);

		if (devices.length === 0) {
			await connection.rollback();

			return json({
				error: 'Testgerät nicht gefunden.'
			}, {
				status: 404
			});
		}

		const response = await operation(
			connection,
			devices[0].id
		);

		if (response.ok) {
			await connection.commit();
		} else {
			await connection.rollback();
		}

		return response;

	} catch (error) {
		await connection.rollback();

		console.error(error);

		return json({
			error: 'Datenbankfehler.'
		}, {
			status: 500
		});

	} finally {
		connection.release();
	}
}

// Zeitpläne abrufen
export async function GET({ locals }) {
	if (locals.user?.role !== 'admin') {
		return json({
			error: 'Keine Berechtigung.'
		}, {
			status: 403
		});
	}

	const [rows] = await db.execute(
		`SELECT control_schedules.*
		 FROM control_schedules
		 JOIN devices ON devices.id = control_schedules.device_id
		 WHERE devices.device_code = ?
		 ORDER BY start_time`,
		[deviceCode]
	);

	return json(rows);
}

// Zeitplan erstellen
export async function POST({ request, locals }) {
	if (locals.user?.role !== 'admin') {
		return json({
			error: 'Keine Berechtigung.'
		}, {
			status: 403
		});
	}

	let data;

	try {
		data = await request.json();
	} catch {
		return json({
			error: 'Ungültige Anfrage.'
		}, {
			status: 400
		});
	}

	const error = validateSchedule(data);

	if (error) {
		return json({ error }, { status: 400 });
	}

	return withDeviceTransaction(async (connection, deviceId) => {

		// Vor dem Speichern auf Konflikte überprüfen
		const conflict = await findConflict(
			connection,
			deviceId,
			data
		);

		if (conflict) {
			return conflictResponse(conflict);
		}

		const [result] = await connection.execute(
			`INSERT INTO control_schedules (
				device_id,
				component,
				start_time,
				duration_seconds,
				power_pct,
				created_by,
				is_active
			)
			VALUES (?, ?, ?, ?, ?, ?, 1)`,
			[
				deviceId,
				data.component,
				data.start_time,
				data.duration_seconds,
				data.component === 'light'
					? data.power_pct
					: null,
				locals.user.id
			]
		);

		return json({
			message: 'Zeitplan wurde gespeichert.',
			schedule_id: result.insertId,
			test_only: true
		}, {
			status: 201
		});
	});
}

// Zeitplan bearbeiten
export async function PATCH({ request, locals }) {
	if (locals.user?.role !== 'admin') {
		return json({
			error: 'Keine Berechtigung.'
		}, {
			status: 403
		});
	}

	let data;

	try {
		data = await request.json();
	} catch {
		return json({
			error: 'Ungültige Anfrage.'
		}, {
			status: 400
		});
	}

	if (!Number.isInteger(data?.id) || data.id <= 0) {
		return json({
			error: 'Ungültige ID.'
		}, {
			status: 400
		});
	}

	if (data.action === 'toggle') {
		if (typeof data.is_active !== 'boolean') {
			return json({
				error: 'Ungültiger Status.'
			}, {
				status: 400
			});
		}
	} else {
		const error = validateSchedule(data);

		if (error) {
			return json({ error }, { status: 400 });
		}
	}

	return withDeviceTransaction(async (connection, deviceId) => {

		const [rows] = await connection.execute(
			`SELECT *
			 FROM control_schedules
			 WHERE id = ?
			 AND device_id = ?`,
			[data.id, deviceId]
		);

		if (rows.length === 0) {
			return json({
				error: 'Zeitplan nicht gefunden.'
			}, {
				status: 404
			});
		}

		const existing = rows[0];

		// Zeitplan aktivieren oder deaktivieren
		if (data.action === 'toggle') {

			// Beim Aktivieren auf Konflikte überprüfen
			if (data.is_active) {
				const conflict = await findConflict(
					connection,
					deviceId,
					existing,
					data.id
				);

				if (conflict) {
					return conflictResponse(conflict);
				}
			}

			await connection.execute(
				`UPDATE control_schedules
				 SET is_active = ?
				 WHERE id = ?
				 AND device_id = ?`,
				[
					data.is_active,
					data.id,
					deviceId
				]
			);

			return json({
				message: 'Status wurde geändert.',
				test_only: true
			});
		}

		// Aktive Zeitpläne beim Bearbeiten überprüfen
		if (Number(existing.is_active) === 1) {

			const conflict = await findConflict(
				connection,
				deviceId,
				data,
				data.id
			);

			if (conflict) {
				return conflictResponse(conflict);
			}
		}

		await connection.execute(
			`UPDATE control_schedules
			 SET
				component = ?,
				start_time = ?,
				duration_seconds = ?,
				power_pct = ?
			 WHERE id = ?
			 AND device_id = ?`,
			[
				data.component,
				data.start_time,
				data.duration_seconds,
				data.component === 'light'
					? data.power_pct
					: null,
				data.id,
				deviceId
			]
		);

		return json({
			message: 'Zeitplan wurde aktualisiert.',
			test_only: true
		});
	});
}

// Zeitplan löschen
export async function DELETE({ request, locals }) {
	if (locals.user?.role !== 'admin') {
		return json({
			error: 'Keine Berechtigung.'
		}, {
			status: 403
		});
	}

	let data;

	try {
		data = await request.json();
	} catch {
		return json({
			error: 'Ungültige Anfrage.'
		}, {
			status: 400
		});
	}

	if (!Number.isInteger(data?.id) || data.id <= 0) {
		return json({
			error: 'Ungültige ID.'
		}, {
			status: 400
		});
	}

	return withDeviceTransaction(async (connection, deviceId) => {

		const [result] = await connection.execute(
			`DELETE FROM control_schedules
			 WHERE id = ?
			 AND device_id = ?`,
			[
				data.id,
				deviceId
			]
		);

		if (result.affectedRows === 0) {
			return json({
				error: 'Zeitplan nicht gefunden.'
			}, {
				status: 404
			});
		}

		return json({
			message: 'Zeitplan wurde gelöscht.',
			test_only: true
		});
	});
}