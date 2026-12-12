import { db } from '$lib/server/db.js';
import { getLocale } from '$lib/paraglide/runtime.js';

export async function load({ fetch, locals }) {
	const language = getLocale();

	const deviceId = 2;
	const deviceCode = 'biobox-sim-01';

	// Aktuelle Sensordaten des Testgeräts
	const [sensorRows] = await db.execute(`
		SELECT *
		FROM sensor_measurements
		WHERE device_id = ?
		ORDER BY measured_at DESC, id DESC
		LIMIT 1
	`, [deviceId]);

	const telemetry = sensorRows[0] ?? null;

	// Aktueller Komponentenstatus
	const statusResponse = await fetch(
		'/api/v1/status?device_id=' + deviceCode
	);

	const status = statusResponse.ok
		? await statusResponse.json()
		: null;

	let sensorData = {
		temperature: null,
		humidity: null,
		soilMoisture: null,
		soilTemperature: null,
		light: null,
		dli: null,
		measuredAt: null,
		sensorHealth: null
	};

	if (telemetry) {
		sensorData = {
			temperature: telemetry.air_temp_c ?? null,
			humidity: telemetry.air_humidity_pct ?? null,
			soilMoisture: telemetry.soil_moisture_pct ?? null,
			soilTemperature: telemetry.soil_temp_c ?? null,
			light: telemetry.light_lux ?? null,
			dli: telemetry.dli_est_mol ?? null,
			measuredAt: telemetry.measured_at ?? null,
			sensorHealth: telemetry.sensor_health ?? null
		};
	}

	// Aktuelle Warnungen des Testgeräts
	const [alerts] = await db.execute(`
		SELECT
			id,
			alert_type,
			severity,
			message,
			message_de,
			message_en,
			message_sq,
			acknowledged_at,
			is_resolved,
			created_at,
			resolved_at
		FROM alerts
		WHERE device_id = ?
		AND is_resolved = FALSE
		ORDER BY
			CASE severity
				WHEN 'critical' THEN 1
				WHEN 'warning' THEN 2
				ELSE 3
			END,
			created_at DESC
		LIMIT 5
	`, [deviceId]);

	for (const alert of alerts) {
		alert.message =
			alert['message_' + language] ?? alert.message;
	}

	// Historische Messdaten
	const [periodRows] = await db.execute(`
		SELECT
			MAX(measured_at) AS latest_measurement,
			CASE
				WHEN MAX(measured_at) >= DATE_SUB(
					UTC_TIMESTAMP(),
					INTERVAL 24 HOUR
				)
				THEN 1
				ELSE 0
			END AS has_recent_data
		FROM sensor_measurements
		WHERE device_id = ?
	`, [deviceId]);

	const latestMeasurement =
		periodRows[0].latest_measurement;

	const hasRecentData =
		Number(periodRows[0].has_recent_data) === 1;

	let history = [];
	let chartEnd = Date.now();

	if (latestMeasurement) {
		if (hasRecentData) {
			const [rows] = await db.execute(`
				SELECT
					measured_at,
					air_temp_c,
					air_humidity_pct,
					soil_moisture_pct,
					light_lux
				FROM sensor_measurements
				WHERE device_id = ?
				AND measured_at >= DATE_SUB(
					UTC_TIMESTAMP(),
					INTERVAL 24 HOUR
				)
				AND measured_at <= UTC_TIMESTAMP(3)
				ORDER BY measured_at ASC, id ASC
			`, [deviceId]);

			history = rows;

		} else {
			const [rows] = await db.execute(`
				SELECT
					measured_at,
					air_temp_c,
					air_humidity_pct,
					soil_moisture_pct,
					light_lux
				FROM sensor_measurements
				WHERE device_id = ?
				AND measured_at >= DATE_SUB(
					?,
					INTERVAL 24 HOUR
				)
				AND measured_at <= ?
				ORDER BY measured_at ASC, id ASC
			`, [
				deviceId,
				latestMeasurement,
				latestMeasurement
			]);

			history = rows;

			chartEnd =
				new Date(latestMeasurement).getTime();
		}
	}

	// Messdaten für die Diagramme
	const chartHistory = history.map(row => ({
		time: new Date(row.measured_at).getTime(),

		temperature:
			row.air_temp_c == null
				? null
				: Number(row.air_temp_c),

		humidity:
			row.air_humidity_pct == null
				? null
				: Number(row.air_humidity_pct),

		soilMoisture:
			row.soil_moisture_pct == null
				? null
				: Number(row.soil_moisture_pct),

		light:
			row.light_lux == null
				? null
				: Number(row.light_lux)
	}));

	// Veränderungen zwischen den letzten zwei Messwerten
	function calculateChange(key) {
		const values = chartHistory
			.map(row => row[key])
			.filter(value => Number.isFinite(value));

		if (values.length < 2) {
			return null;
		}

		const current = values[values.length - 1];
		const previous = values[values.length - 2];

		return Number((current - previous).toFixed(1));
	}

	const sensorChanges = {
		temperature: calculateChange('temperature'),
		humidity: calculateChange('humidity'),
		soilMoisture: calculateChange('soilMoisture'),
		light: calculateChange('light')
	};

	// Durchschnittliche Lichtstärke pro Stunde
	const hourlyValues = {};

	for (const row of chartHistory) {
		if (row.light === null) continue;

		const date = new Date(row.time);

		date.setUTCMinutes(0, 0, 0);

		const hour = date.getTime();

		if (!hourlyValues[hour]) {
			hourlyValues[hour] = [];
		}

		hourlyValues[hour].push(row.light);
	}

	const lightHistory = Object.entries(hourlyValues)
		.map(([time, values]) => ({
			time: Number(time),

			value: Math.round(
				values.reduce((sum, value) => sum + value, 0) /
				values.length
			)
		}))
		.sort((a, b) => a.time - b.time);

	// Neuestes analysiertes Pflanzenbild
	// Bild und Analyse gehören zum selben Datensatz
	const [analysisRows] = await db.execute(`
		SELECT
			images.id AS image_id,
			images.device_id,
			images.captured_at,
			images.file_name,
			images.file_path,

			vision_analysis.leaf_area_cm2,
			vision_analysis.canopy_cover_pct,
			vision_analysis.leaf_coverage_pct,
			vision_analysis.plant_pixels,
			vision_analysis.leaf_diameter_px,
			vision_analysis.diameter_mm,
			vision_analysis.visible_leaf_count,

			vision_analysis.greenness_index,
			vision_analysis.yellow_fraction_pct,
			vision_analysis.brown_fraction_pct,

			vision_analysis.usable,
			vision_analysis.measurement_mode,
			vision_analysis.scale_status,
			vision_analysis.processed_at,

			health_assessments.health_score,
			health_assessments.health_status,
			health_assessments.scoring_version,

			health_assessments.health_category,
			health_assessments.health_category_de,
			health_assessments.health_category_en,
			health_assessments.health_category_sq,

			health_assessments.health_trend_24h,

			health_assessments.health_warnings,
			health_assessments.health_warnings_de,
			health_assessments.health_warnings_en,
			health_assessments.health_warnings_sq,

			health_assessments.computed_at,

			health_references.approved_at
				AS reference_approved_at,

			health_references.image_count
				AS reference_image_count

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
			ON health_references.id =
				health_assessments.reference_id

		WHERE images.device_id = ?

		ORDER BY images.captured_at DESC, images.id DESC

		LIMIT 1
	`, [deviceId]);

	const analysis = analysisRows[0] ?? null;

	// Pflanzenbild für das Dashboard
	const latestImage = analysis
		? {
			id: analysis.image_id,
			captured_at: analysis.captured_at,
			file_name: analysis.file_name,
			file_path: analysis.file_path
		}
		: null;

	// Gesundheitsbewertung derselben Aufnahme
	const plantHealth = analysis
		? {
			...analysis,

			canopy_cover_pct:
				analysis.leaf_coverage_pct ??
				analysis.canopy_cover_pct,

			health_category:
				analysis['health_category_' + language] ??
				analysis.health_category,

			health_warnings:
				analysis['health_warnings_' + language] ??
				analysis.health_warnings
		}
		: null;

	// Letzte Aktivitäten des Testgeräts
	const [activities] = await db.execute(`
		SELECT
			id,
			alert_type,
			severity,
			message,
			message_de,
			message_en,
			message_sq,
			is_resolved,
			created_at
		FROM alerts
		WHERE device_id = ?
		ORDER BY created_at DESC, id DESC
		LIMIT 5
	`, [deviceId]);

	for (const activity of activities) {
		activity.message =
			activity['message_' + language] ??
			activity.message;
	}

	// Daten an das Dashboard übergeben
	return {
		username: locals.user?.username ?? null,

		sensorData,
		sensorChanges,
		statusData: status,

		latestAlert: alerts.length > 0
			? alerts[0]
			: null,

		chartHistory,
		chartEnd,
		hasRecentData,
		lightHistory,

		latestImage,
		plantHealth,
		activities
	};
}