import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

export async function POST({ request }) {
	let data;

	try {
		data = await request.json();
	} catch {
		return json(
			{ error: 'Ungültige JSON-Daten.' },
			{ status: 400 }
		);
	}

	const {
		device_id,
		first_image_id,
		last_image_id,
		image_count,
		ref_greenness_index,
		ref_saturation,
		ref_hue,
		ref_yellow_pct,
		ref_brown_pct
	} = data ?? {};

	// Pflichtfelder überprüfen

	if (!device_id) {
		return json(
			{ error: 'device_id fehlt.' },
			{ status: 400 }
		);
	}

	if (
		!Number.isInteger(first_image_id) ||
		first_image_id <= 0 ||
		!Number.isInteger(last_image_id) ||
		last_image_id <= 0
	) {
		return json(
			{ error: 'Ungültige Bild-IDs.' },
			{ status: 400 }
		);
	}

	if (
		!Number.isInteger(image_count) ||
		image_count <= 0 ||
		image_count > 65535
	) {
		return json(
			{ error: 'Ungültige Bildanzahl.' },
			{ status: 400 }
		);
	}

	// Referenzwerte überprüfen

	const referenceValues = [
		ref_greenness_index,
		ref_saturation,
		ref_hue,
		ref_yellow_pct,
		ref_brown_pct
	];

	if (
		referenceValues.some(
			value => typeof value !== 'number' ||
				!Number.isFinite(value)
		)
	) {
		return json(
			{ error: 'Ungültige oder fehlende Referenzwerte.' },
			{ status: 400 }
		);
	}

	// Gerät suchen

	const [devices] = await db.execute(
		`SELECT id
		 FROM devices
		 WHERE device_code = ?
		 LIMIT 1`,
		[device_id]
	);

	if (devices.length === 0) {
		return json(
			{ error: 'Gerät wurde nicht gefunden.' },
			{ status: 404 }
		);
	}

	const deviceId = devices[0].id;

	// Zugehörigkeit der Referenzbilder überprüfen

	const [images] = await db.execute(
		`SELECT id
		 FROM images
		 WHERE device_id = ?
		 AND id IN (?, ?)`,
		[
			deviceId,
			first_image_id,
			last_image_id
		]
	);

	const expectedImageCount =
		first_image_id === last_image_id ? 1 : 2;

	if (images.length !== expectedImageCount) {
		return json(
			{
				error: 'Referenzbilder fehlen oder gehören nicht zum Gerät.'
			},
			{ status: 400 }
		);
	}

	// Referenz speichern oder vorhandene Referenz wiederverwenden

	const [result] = await db.execute(
		`INSERT INTO health_references (
			device_id,
			first_image_id,
			last_image_id,
			image_count,
			ref_greenness_index,
			ref_saturation,
			ref_hue,
			ref_yellow_pct,
			ref_brown_pct
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON DUPLICATE KEY UPDATE
			id = LAST_INSERT_ID(id)`,
		[
			deviceId,
			first_image_id,
			last_image_id,
			image_count,
			ref_greenness_index,
			ref_saturation,
			ref_hue,
			ref_yellow_pct,
			ref_brown_pct
		]
	);

	return json({
		message: 'Gesundheitsreferenz ist verfügbar.',
		reference_id: result.insertId
	});
}