import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

// Zielwerte abrufen
export async function GET({ locals }) {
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

	const [rows] = await db.execute(
		`SELECT control_targets.*
		 FROM control_targets
		 JOIN devices ON devices.id = control_targets.device_id
		 WHERE devices.device_code = ?`,
		['biobox-sim-01']
	);

	if (rows.length === 0) {
		return json(
			{ error: 'Keine Zielwerte vorhanden.' },
			{ status: 404 }
		);
	}

	return json(rows[0]);
}

// Zielwerte ändern
export async function PATCH({ request, locals }) {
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

	let data;

	try {
		data = await request.json();
	} catch {
		return json(
			{ error: 'Ungültige Anfrage.' },
			{ status: 400 }
		);
	}

	const field = data?.field;
	const value = data?.value;

	// Erlaubte Zielwerte und vorläufige Testgrenzen
	const limits = {
		air_temp_target_c: { min: 20, max: 28 },
		air_humidity_target_pct: { min: 50, max: 70 },
		soil_moisture_target_pct: { min: 30, max: 60 },
		dli_target_mol: { min: 16, max: 20 }
	};

	if (!Object.hasOwn(limits, field)) {
		return json(
			{ error: 'Unbekannter Zielwert.' },
			{ status: 400 }
		);
	}

	if (
		typeof value !== 'number' ||
		!Number.isFinite(value) ||
		value < limits[field].min ||
		value > limits[field].max
	) {
		return json(
			{ error: 'Zielwert außerhalb des erlaubten Testbereichs.' },
			{ status: 400 }
		);
	}

	const [result] = await db.execute(
		`UPDATE control_targets
		 JOIN devices ON devices.id = control_targets.device_id
		 SET control_targets.${field} = ?,
		     control_targets.updated_by = ?,
		     control_targets.updated_at = UTC_TIMESTAMP(3)
		 WHERE devices.device_code = ?`,
		[value, locals.user.id, 'biobox-sim-01']
	);

	if (result.affectedRows === 0) {
		return json(
			{ error: 'Keine Zielwerte vorhanden.' },
			{ status: 404 }
		);
	}

	return json({
		message: 'Zielwert wurde gespeichert.',
		field,
		value,
		test_only: true
	});
}