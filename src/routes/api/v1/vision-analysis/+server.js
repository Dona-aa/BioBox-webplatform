import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

// Unterstützte Computer-Vision-Messwerte
const fields = [
	'leaf_area_cm2',
	'canopy_cover_pct',
	'greenness_index',
	'yellow_fraction_pct',
	'mean_r',
	'mean_g',
	'mean_b',
	'mean_hue',
	'mean_saturation',
	'brown_fraction_pct',
	'usable',
	'quality_flags',
	'plant_pixels',
	'leaf_coverage_pct',
	'leaf_diameter_px',
	'diameter_mm',
	'visible_leaf_count',
	'visible_leaf_count_method',
	'compactness',
	'sharpness',
	'noise',
	'image_brightness',
	'color_hex',
	'scale_source',
	'mm_per_px',
	'pipeline_version',
	'growth_rate_cm2_per_day',
	'visible_pixel_change_per_day',
	'growth_rate_pct_per_day',
	'largest_component_pct',
	'overexposed_pct',
	'measurement_mode',
	'scale_status',
	'lens_corrected'
];

// Textfelder
const textFields = [
	'quality_flags',
	'visible_leaf_count_method',
	'color_hex',
	'scale_source',
	'pipeline_version',
	'measurement_mode',
	'scale_status'
];

// Boolesche Felder
const booleanFields = [
	'usable',
	'lens_corrected'
];

// Ganzzahlige Messwerte
const integerFields = [
	'plant_pixels',
	'visible_leaf_count'
];

// Prozentwerte
const percentageFields = [
	'canopy_cover_pct',
	'yellow_fraction_pct',
	'brown_fraction_pct',
	'leaf_coverage_pct',
	'largest_component_pct',
	'overexposed_pct'
];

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

	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		return json(
			{ error: 'Ungültige Analysedaten.' },
			{ status: 400 }
		);
	}

	const image_id = data.image_id;

	// Bild-ID überprüfen
	if (!Number.isSafeInteger(image_id) || image_id <= 0) {
		return json(
			{ error: 'Ungültige Bild-ID.' },
			{ status: 400 }
		);
	}

	// Überprüfen, ob das Bild existiert
	const [images] = await db.execute(
		'SELECT id FROM images WHERE id = ?',
		[image_id]
	);

	if (images.length === 0) {
		return json(
			{ error: 'Bild wurde nicht gefunden.' },
			{ status: 404 }
		);
	}

	const values = [];

	// Messwerte überprüfen
	for (const field of fields) {
		let value = data[field] ?? null;

		if (value === null) {
			values.push(field === 'usable' ? 0 : null);
			continue;
		}

		if (textFields.includes(field)) {
			if (typeof value !== 'string') {
				return json(
					{ error: `Ungültiger Textwert: ${field}` },
					{ status: 400 }
				);
			}
		}

		else if (booleanFields.includes(field)) {
			if (
				typeof value !== 'boolean' &&
				value !== 0 &&
				value !== 1
			) {
				return json(
					{ error: `Ungültiger Wahrheitswert: ${field}` },
					{ status: 400 }
				);
			}

			value = value ? 1 : 0;
		}

		else {
			if (typeof value !== 'number' || !Number.isFinite(value)) {
				return json(
					{ error: `Ungültiger Messwert: ${field}` },
					{ status: 400 }
				);
			}

			if (
				integerFields.includes(field) &&
				(!Number.isSafeInteger(value) || value < 0)
			) {
				return json(
					{ error: `Ungültige Ganzzahl: ${field}` },
					{ status: 400 }
				);
			}

			if (
				percentageFields.includes(field) &&
				(value < 0 || value > 100)
			) {
				return json(
					{ error: `Ungültiger Prozentwert: ${field}` },
					{ status: 400 }
				);
			}
		}

		values.push(value);
	}

	// Farbwert überprüfen
	if (
		data.color_hex != null &&
		!/^#[0-9a-fA-F]{6}$/.test(data.color_hex)
	) {
		return json(
			{ error: 'Ungültiger HEX-Farbwert.' },
			{ status: 400 }
		);
	}

	// SQL-Anweisung aus den festgelegten Spalten erstellen
	const columns = ['image_id', ...fields];

	const placeholders = columns
		.map(() => '?')
		.join(', ');

	const updates = fields
		.map(field => `${field} = VALUES(${field})`)
		.join(', ');

	// Analyse speichern oder aktualisieren
	const [result] = await db.execute(
		`INSERT INTO vision_analysis (
			${columns.join(', ')}
		)
		VALUES (${placeholders})

		ON DUPLICATE KEY UPDATE
			id = LAST_INSERT_ID(id),
			${updates},
			processed_at = CURRENT_TIMESTAMP`,
		[image_id, ...values]
	);

	return json({
		message: 'Computer-Vision-Analyse wurde gespeichert oder aktualisiert.',
		analysis_id: result.insertId,
		image_id
	});
}