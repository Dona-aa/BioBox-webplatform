import { db } from '$lib/server/db.js';
import { getLocale } from '$lib/paraglide/runtime.js';

// Datenbankabfrage für die Pflanzenanalyse
const analysisQuery = `
	SELECT
		images.id AS image_id,
		images.device_id,
		images.captured_at,
		images.file_name,
		images.file_path,

		vision_analysis.leaf_area_cm2,
		vision_analysis.canopy_cover_pct,
		vision_analysis.plant_pixels,
		vision_analysis.leaf_coverage_pct,
		vision_analysis.leaf_diameter_px,
		vision_analysis.diameter_mm,
		vision_analysis.visible_leaf_count,
		vision_analysis.visible_leaf_count_method,
		vision_analysis.compactness,

		vision_analysis.growth_rate_cm2_per_day,
		vision_analysis.growth_rate_pct_per_day,
		vision_analysis.visible_pixel_change_per_day,

		vision_analysis.greenness_index,
		vision_analysis.yellow_fraction_pct,
		vision_analysis.brown_fraction_pct,
		vision_analysis.mean_r,
		vision_analysis.mean_g,
		vision_analysis.mean_b,
		vision_analysis.mean_hue,
		vision_analysis.mean_saturation,
		vision_analysis.color_hex,

		vision_analysis.sharpness,
		vision_analysis.noise,
		vision_analysis.image_brightness,
		vision_analysis.largest_component_pct,
		vision_analysis.overexposed_pct,
		vision_analysis.quality_flags,
		vision_analysis.usable,

		vision_analysis.scale_source,
		vision_analysis.scale_status,
		vision_analysis.measurement_mode,
		vision_analysis.mm_per_px,
		vision_analysis.lens_corrected,
		vision_analysis.pipeline_version,
		vision_analysis.processed_at,

		health_assessments.id AS assessment_id,
		health_assessments.reference_id,
		health_assessments.scoring_version,
		health_assessments.health_status,
		health_assessments.health_score,
		health_assessments.health_score_raw,

		health_assessments.health_category,
		health_assessments.health_category_de,
		health_assessments.health_category_en,
		health_assessments.health_category_sq,

		health_assessments.health_trend_24h,

		health_assessments.health_warnings,
		health_assessments.health_warnings_de,
		health_assessments.health_warnings_en,
		health_assessments.health_warnings_sq,

		health_assessments.score_green,
		health_assessments.score_yellow,
		health_assessments.score_brown,
		health_assessments.score_saturation,
		health_assessments.score_hue,

		health_assessments.computed_at,

		health_references.approved_at AS reference_approved_at,
		health_references.image_count AS reference_image_count

	FROM images

	INNER JOIN vision_analysis
		ON vision_analysis.image_id = images.id

	LEFT JOIN health_assessments
		ON health_assessments.id = (
			SELECT h.id
			FROM health_assessments h
			WHERE h.image_id = images.id
			ORDER BY h.computed_at DESC, h.id DESC
			LIMIT 1
		)

	LEFT JOIN health_references
		ON health_references.id = health_assessments.reference_id
`;

// Gesundheitskategorien und Warnungen übersetzen
function translateAnalysis(analysis, language) {
	return {
		...analysis,

		health_category:
			analysis['health_category_' + language]
			?? analysis.health_category,

		health_warnings:
			analysis['health_warnings_' + language]
			?? analysis.health_warnings
	};
}

export async function load() {
	const language = getLocale();

	// Aktuelles BioBox-Testgerät
	const deviceId = 2;

	// Aktuellstes analysiertes Bild abrufen
	const [rows] = await db.execute(`
		${analysisQuery}

		WHERE images.device_id = ?

		ORDER BY images.captured_at DESC, images.id DESC
		LIMIT 1
	`, [deviceId]);

	const analysis = rows.length > 0
		? translateAnalysis(rows[0], language)
		: null;

	// Keine Analysedaten vorhanden
	if (!analysis) {
		return {
			analysis: null,
			history: []
		};
	}

	// Historische Analysedaten abrufen
	const [historyRows] = await db.execute(`
		${analysisQuery}

		WHERE images.device_id = ?

		ORDER BY images.captured_at DESC, images.id DESC
		LIMIT 100
	`, [deviceId]);

	// Chronologische Reihenfolge für Diagramme
	const history = historyRows
		.reverse()
		.map(row => translateAnalysis(row, language));

	return {
		analysis,
		history
	};
}