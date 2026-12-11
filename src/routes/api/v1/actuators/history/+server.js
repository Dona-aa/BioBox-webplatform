import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

// Steuerungsprotokoll abrufen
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
		`SELECT
			actuator_commands.id,
			actuator_commands.component,
			actuator_commands.action,
			actuator_commands.value,
			actuator_commands.status,
			actuator_commands.created_at,
			actuator_commands.executed_at,
			actuator_commands.error_message
		FROM actuator_commands
		JOIN devices ON devices.id = actuator_commands.device_id
		WHERE devices.device_code = ?
		ORDER BY actuator_commands.created_at DESC,
		         actuator_commands.id DESC
		LIMIT 50`,
		['biobox-sim-01']
	);

	return json(rows);
}