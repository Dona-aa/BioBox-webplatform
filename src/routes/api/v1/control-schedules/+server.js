import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

// Zeitpläne abrufen
export async function GET({ locals }) {
	if (locals.user?.role !== 'admin') {
		return json({ error: 'Keine Berechtigung.' }, { status: 403 });
	}

	const [rows] = await db.execute(
		`SELECT control_schedules.*
		 FROM control_schedules
		 JOIN devices ON devices.id = control_schedules.device_id
		 WHERE devices.device_code = ?
		 ORDER BY start_time`,
		['biobox-sim-01']
	);

	return json(rows);
}

// Zeitplan erstellen
export async function POST({ request, locals }) {
	if (locals.user?.role !== 'admin') {
		return json({ error: 'Keine Berechtigung.' }, { status: 403 });
	}

	let data;

	try {
		data = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	const error = validateSchedule(data);

	if (error) {
		return json({ error }, { status: 400 });
	}

	const [devices] = await db.execute(
		'SELECT id FROM devices WHERE device_code = ?',
		['biobox-sim-01']
	);

	if (devices.length === 0) {
		return json({ error: 'Testgerät nicht gefunden.' }, { status: 404 });
	}

	const [result] = await db.execute(
		`INSERT INTO control_schedules (
			device_id,
			component,
			start_time,
			duration_seconds,
			power_pct,
			created_by
		)
		VALUES (?, ?, ?, ?, ?, ?)`,
		[
			devices[0].id,
			data.component,
			data.start_time,
			data.duration_seconds,
			data.component === 'light' ? data.power_pct : null,
			locals.user.id
		]
	);

	return json({
		message: 'Zeitplan wurde gespeichert.',
		schedule_id: result.insertId,
		test_only: true
	}, { status: 201 });
}

// Zeitplan bearbeiten
export async function PATCH({ request, locals }) {
	if (locals.user?.role !== 'admin') {
		return json({ error: 'Keine Berechtigung.' }, { status: 403 });
	}

	let data;

	try {
		data = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	if (!Number.isInteger(data?.id) || data.id <= 0) {
		return json({ error: 'Ungültige ID.' }, { status: 400 });
	}

	// Zeitplan aktivieren oder deaktivieren
	if (data.action === 'toggle') {
		if (typeof data.is_active !== 'boolean') {
			return json({ error: 'Ungültiger Status.' }, { status: 400 });
		}

		const [result] = await db.execute(
			`UPDATE control_schedules
			 JOIN devices ON devices.id = control_schedules.device_id
			 SET control_schedules.is_active = ?
			 WHERE control_schedules.id = ?
			 AND devices.device_code = ?`,
			[
				data.is_active,
				data.id,
				'biobox-sim-01'
			]
		);

		if (result.affectedRows === 0) {
			return json({ error: 'Zeitplan nicht gefunden.' }, { status: 404 });
		}

		return json({
			message: 'Status wurde geändert.',
			test_only: true
		});
	}

	// Zeitplan bearbeiten
	const error = validateSchedule(data);

	if (error) {
		return json({ error }, { status: 400 });
	}

	const [result] = await db.execute(
		`UPDATE control_schedules
		 JOIN devices ON devices.id = control_schedules.device_id
		 SET
			control_schedules.component = ?,
			control_schedules.start_time = ?,
			control_schedules.duration_seconds = ?,
			control_schedules.power_pct = ?
		 WHERE control_schedules.id = ?
		 AND devices.device_code = ?`,
		[
			data.component,
			data.start_time,
			data.duration_seconds,
			data.component === 'light' ? data.power_pct : null,
			data.id,
			'biobox-sim-01'
		]
	);

	if (result.affectedRows === 0) {
		return json({ error: 'Zeitplan nicht gefunden.' }, { status: 404 });
	}

	return json({
		message: 'Zeitplan wurde aktualisiert.',
		test_only: true
	});
}

// Zeitplan löschen
export async function DELETE({ request, locals }) {
	if (locals.user?.role !== 'admin') {
		return json({ error: 'Keine Berechtigung.' }, { status: 403 });
	}

	let data;

	try {
		data = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	if (!Number.isInteger(data?.id) || data.id <= 0) {
		return json({ error: 'Ungültige ID.' }, { status: 400 });
	}

	const [result] = await db.execute(
		`DELETE control_schedules
		 FROM control_schedules
		 JOIN devices ON devices.id = control_schedules.device_id
		 WHERE control_schedules.id = ?
		 AND devices.device_code = ?`,
		[
			data.id,
			'biobox-sim-01'
		]
	);

	if (result.affectedRows === 0) {
		return json({ error: 'Zeitplan nicht gefunden.' }, { status: 404 });
	}

	return json({
		message: 'Zeitplan wurde gelöscht.',
		test_only: true
	});
}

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

	const maxDuration = data.component === 'light' ? 86400 : 60;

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