import { db } from '$lib/server/db.js';

export async function load({ fetch }) {
	let latest = null;
	let status = null;
	let camera = null;
	let connectionError = false;

	// Aktuelle Sensorwerte
	try {
		const response = await fetch('/api/v1/telemetry');

		if (response.ok) {
			latest = await response.json();
		} else if (response.status !== 404) {
			connectionError = true;
		}
	} catch {
		connectionError = true;
	}

	// Aktueller Aktorenstatus
	try {
		const response = await fetch('/api/v1/status');

		if (response.ok) {
			const result = await response.json();

			if (!latest || result.device_id === latest.device_id) {
				status = result;
			}
		}
	} catch (error) {
		console.error('Statusdaten konnten nicht geladen werden:', error);
	}

	// Letztes Kamerabild
	try {
		const [rows] = await db.execute(`
			SELECT
				images.id,
				images.captured_at,
				images.file_name,
				images.file_path
			FROM images
			JOIN devices ON devices.id = images.device_id
			WHERE (? IS NULL OR devices.device_code = ?)
			ORDER BY images.captured_at DESC
			LIMIT 1
		`, [
			latest?.device_id ?? status?.device_id ?? null,
			latest?.device_id ?? status?.device_id ?? null
		]);

		camera = rows[0] ?? null;

	} catch (error) {
		console.error('Kamerabild konnte nicht geladen werden:', error);
	}

	return {
		latest,
		status,
		camera,
		connectionError
	};
}