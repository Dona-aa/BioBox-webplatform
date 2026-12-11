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

	const component = data?.component;
	const startTime = data?.start_time;
	const duration = data?.duration_seconds;
	const power = data?.power_pct;

	// Komponente überprüfen
	if (!['light', 'water', 'nutrient'].includes(component)) {
		return json({ error: 'Ungültige Komponente.' }, { status: 400 });
	}

	// Startzeit überprüfen
	if (
		typeof startTime !== 'string' ||
		!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)
	) {
		return json({ error: 'Ungültige Startzeit.' }, { status: 400 });
	}

	// Laufzeit überprüfen
	const maxDuration = component === 'light' ? 86400 : 60;

	if (
		!Number.isInteger(duration) ||
		duration <= 0 ||
		duration > maxDuration
	) {
		return json({ error: 'Ungültige Laufzeit.' }, { status: 400 });
	}

	// Beleuchtungsleistung überprüfen
	if (component === 'light') {
		if (!Number.isInteger(power) || power < 1 || power > 100) {
			return json({ error: 'Ungültige Leistung.' }, { status: 400 });
		}
	}

	// Testgerät ermitteln
	const [devices] = await db.execute(
		'SELECT id FROM devices WHERE device_code = ?',
		['biobox-sim-01']
	);

	if (devices.length === 0) {
		return json({ error: 'Testgerät nicht gefunden.' }, { status: 404 });
	}

	// Zeitplan speichern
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
			component,
			startTime,
			duration,
			component === 'light' ? power : null,
			locals.user.id
		]
	);

	return json({
		message: 'Zeitplan wurde gespeichert.',
		schedule_id: result.insertId,
		test_only: true
	}, { status: 201 });
}