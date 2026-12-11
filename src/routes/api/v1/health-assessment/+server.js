import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

// Mehrsprachige Gesundheitskategorien
const categories = {
	very_good: {
		value: 'sehr gut',
		de: 'Sehr gut',
		en: 'Very good',
		sq: 'Shumë mirë'
	},
	good: {
		value: 'gut',
		de: 'Gut',
		en: 'Good',
		sq: 'Mirë'
	},
	observe: {
		value: 'beobachten',
		de: 'Beobachten',
		en: 'Monitor',
		sq: 'Për t’u monitoruar'
	},
	concerning: {
		value: 'auffaellig',
		de: 'Auffällig',
		en: 'Concerning',
		sq: 'Shqetësuese'
	},
	critical: {
		value: 'kritisch',
		de: 'Kritisch',
		en: 'Critical',
		sq: 'Kritike'
	},
	no_data: {
		value: 'keine_daten',
		de: 'Keine Daten',
		en: 'No data',
		sq: 'Nuk ka të dhëna'
	}
};

// Gesundheitskategorie ermitteln
function getCategory(value) {
	if (Object.hasOwn(categories, value)) {
		return categories[value];
	}

	return Object.values(categories).find(
		category => category.value === value
	);
}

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
		image_id,
		reference_id,
		scoring_version,
		health_status,
		health_score,
		health_score_raw,
		health_category,
		health_trend_24h,
		health_warnings,
		score_green,
		score_yellow,
		score_brown,
		score_saturation,
		score_hue
	} = data ?? {};

	// Bild-ID überprüfen
	if (!Number.isInteger(image_id) || image_id <= 0) {
		return json(
			{ error: 'Ungültige Bild-ID.' },
			{ status: 400 }
		);
	}

	// Referenz-ID überprüfen
	if (!Number.isInteger(reference_id) || reference_id <= 0) {
		return json(
			{ error: 'Ungültige Referenz-ID.' },
			{ status: 400 }
		);
	}

	// Scoring-Version überprüfen
	if (
		typeof scoring_version !== 'string' ||
		scoring_version.trim() === '' ||
		scoring_version.length > 50
	) {
		return json(
			{ error: 'Ungültige Scoring-Version.' },
			{ status: 400 }
		);
	}

	// Health Status überprüfen
	if (
		health_status != null &&
		(
			typeof health_status !== 'string' ||
			health_status.length > 255
		)
	) {
		return json(
			{ error: 'Ungültiger Gesundheitsstatus.' },
			{ status: 400 }
		);
	}

	// Gesundheitswerte überprüfen
	const scores = [
		health_score,
		health_score_raw,
		score_green,
		score_yellow,
		score_brown,
		score_saturation,
		score_hue
	];

	for (const score of scores) {
		if (
			score != null &&
			(
				typeof score !== 'number' ||
				!Number.isFinite(score) ||
				score < 0 ||
				score > 100
			)
		) {
			return json(
				{
					error: 'Gesundheitswerte müssen zwischen 0 und 100 liegen.'
				},
				{ status: 400 }
			);
		}
	}

	// Gesundheitskategorie übersetzen
	const category = getCategory(health_category);

	if (!category) {
		return json(
			{ error: 'Unbekannte Gesundheitskategorie.' },
			{ status: 400 }
		);
	}

	// Bild suchen
	const [images] = await db.execute(
		`SELECT id, device_id
		 FROM images
		 WHERE id = ?
		 LIMIT 1`,
		[image_id]
	);

	if (images.length === 0) {
		return json(
			{ error: 'Bild wurde nicht gefunden.' },
			{ status: 404 }
		);
	}

	// Referenz suchen
	const [references] = await db.execute(
		`SELECT id, device_id
		 FROM health_references
		 WHERE id = ?
		 LIMIT 1`,
		[reference_id]
	);

	if (references.length === 0) {
		return json(
			{ error: 'Gesundheitsreferenz wurde nicht gefunden.' },
			{ status: 404 }
		);
	}

	// Gerätezugehörigkeit überprüfen
	if (images[0].device_id !== references[0].device_id) {
		return json(
			{
				error: 'Bild und Referenz gehören nicht zum selben Gerät.'
			},
			{ status: 400 }
		);
	}

	// Mehrsprachige Gesundheitswarnungen
	const health_warnings_de = data.health_warnings_de ?? null;
	const health_warnings_en = data.health_warnings_en ?? null;
	const health_warnings_sq = data.health_warnings_sq ?? null;

	// Gesundheitsbewertung speichern oder aktualisieren
	const [result] = await db.execute(
		`INSERT INTO health_assessments (
			image_id,
			reference_id,
			scoring_version,
			health_status,
			health_score,
			health_score_raw,
			health_category,
			health_category_de,
			health_category_en,
			health_category_sq,
			health_trend_24h,
			health_warnings,
			health_warnings_de,
			health_warnings_en,
			health_warnings_sq,
			score_green,
			score_yellow,
			score_brown,
			score_saturation,
			score_hue
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

		ON DUPLICATE KEY UPDATE
			id = LAST_INSERT_ID(id),
			reference_id = VALUES(reference_id),
			health_status = VALUES(health_status),
			health_score = VALUES(health_score),
			health_score_raw = VALUES(health_score_raw),
			health_category = VALUES(health_category),
			health_category_de = VALUES(health_category_de),
			health_category_en = VALUES(health_category_en),
			health_category_sq = VALUES(health_category_sq),
			health_trend_24h = VALUES(health_trend_24h),
			health_warnings = VALUES(health_warnings),
			health_warnings_de = VALUES(health_warnings_de),
			health_warnings_en = VALUES(health_warnings_en),
			health_warnings_sq = VALUES(health_warnings_sq),
			score_green = VALUES(score_green),
			score_yellow = VALUES(score_yellow),
			score_brown = VALUES(score_brown),
			score_saturation = VALUES(score_saturation),
			score_hue = VALUES(score_hue),
			computed_at = CURRENT_TIMESTAMP`,
		[
			image_id,
			reference_id,
			scoring_version,
			health_status ?? null,
			health_score ?? null,
			health_score_raw ?? null,
			category.value,
			category.de,
			category.en,
			category.sq,
			health_trend_24h ?? null,
			health_warnings ?? null,
			health_warnings_de,
			health_warnings_en,
			health_warnings_sq,
			score_green ?? null,
			score_yellow ?? null,
			score_brown ?? null,
			score_saturation ?? null,
			score_hue ?? null
		]
	);

	return json({
		message: 'Gesundheitsbewertung wurde gespeichert oder aktualisiert.',
		assessment_id: result.insertId,
		image_id
	});
}