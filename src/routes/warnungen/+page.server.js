import { fail, redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';
import { getLocale } from '$lib/paraglide/runtime.js';
import { generateAlerts } from '$lib/server/alerts.js';

export async function load({ locals }) {
	if (!locals.user) {
		throw redirect(303, '/login');
	}

	const language = getLocale();

	let generationError = false;

	// Automatische Warnungserkennung ausführen
	try {
		await generateAlerts();
	} catch (error) {
		generationError = true;

		console.error(
			'Automatische Warnungserkennung fehlgeschlagen:',
			error
		);
	}

	// Warnungen des Testgeräts abrufen
	const [alerts] = await db.execute(`
		SELECT
			alerts.id,
			alerts.device_id,
			alerts.alert_type,
			alerts.severity,
			alerts.message,
			alerts.message_de,
			alerts.message_en,
			alerts.message_sq,
			alerts.acknowledged_by,
			alerts.acknowledged_at,
			alerts.is_resolved,
			alerts.created_at,
			alerts.resolved_at
		FROM alerts
		JOIN devices ON devices.id = alerts.device_id
		WHERE devices.device_code = ?
		ORDER BY alerts.created_at DESC, alerts.id DESC
	`, ['biobox-sim-01']);

	// Warnmeldungen in der ausgewählten Sprache anzeigen
	for (const alert of alerts) {
		alert.message =
			alert['message_' + language] ?? alert.message;
	}

	return {
		alerts,
		generationError
	};
}

export const actions = {
	acknowledge: async ({ request, locals }) => {
		if (!locals.user) {
			throw redirect(303, '/login');
		}

		const formData = await request.formData();
		const alertId = Number(formData.get('alertId'));

		if (!Number.isInteger(alertId) || alertId <= 0) {
			return fail(400);
		}

		// Warnung bestätigen
		const [result] = await db.execute(
			`UPDATE alerts
			 JOIN devices ON devices.id = alerts.device_id
			 SET
				alerts.acknowledged_by = ?,
				alerts.acknowledged_at = UTC_TIMESTAMP(3)
			 WHERE alerts.id = ?
			 AND devices.device_code = ?
			 AND alerts.is_resolved = FALSE
			 AND alerts.acknowledged_at IS NULL`,
			[
				locals.user.id,
				alertId,
				'biobox-sim-01'
			]
		);

		if (result.affectedRows === 0) {
			return fail(409, {
				message: 'Warnung konnte nicht bestätigt werden.'
			});
		}

		return {
			success: true
		};
	}
};