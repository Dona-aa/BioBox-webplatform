import { db } from '$lib/server/db.js';
import { getLocale } from '$lib/paraglide/runtime.js';

export async function load({ fetch, locals }) {
	const language = getLocale();

	// Aktuelle Sensordaten
	const telemetryResponse = await fetch('/api/v1/telemetry');

	const telemetry = telemetryResponse.ok
		? await telemetryResponse.json()
		: null;

	// Aktueller Komponentenstatus
	const statusResponse = await fetch('/api/v1/status');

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
		measuredAt: null
	};

	if (telemetry) {
		sensorData = {
			temperature: telemetry.air_temp_c ?? null,
			humidity: telemetry.air_humidity_pct ?? null,
			soilMoisture: telemetry.soil_moisture_pct ?? null,
			soilTemperature: telemetry.soil_temp_c ?? null,
			light: telemetry.light_lux ?? null,
			dli: telemetry.dli_est_mol ?? null,
			measuredAt: telemetry.measured_at ?? null
		};
	}

	// Aktuelle Warnungen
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
		WHERE is_resolved = FALSE
		ORDER BY created_at DESC
		LIMIT 5
	`);

	for (const alert of alerts) {
		alert.message = alert['message_' + language] ?? alert.message;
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
	`);

	const latestMeasurement = periodRows[0].latest_measurement;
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
				WHERE measured_at >= DATE_SUB(
					UTC_TIMESTAMP(),
					INTERVAL 24 HOUR
				)
				AND measured_at <= UTC_TIMESTAMP()
				ORDER BY measured_at ASC
			`);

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
				WHERE measured_at >= DATE_SUB(
					(SELECT MAX(measured_at)
					 FROM sensor_measurements),
					INTERVAL 24 HOUR
				)
				AND measured_at <= (
					SELECT MAX(measured_at)
					FROM sensor_measurements
				)
				ORDER BY measured_at ASC
			`);

			history = rows;
			chartEnd = new Date(latestMeasurement).getTime();
		}
	}

	// Messdaten für die Diagramme
	const chartHistory = history.map((row) => ({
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

	// Veränderungen zwischen den letzten zwei gültigen Messwerten
	function calculateChange(key) {
		const values = chartHistory
			.map((row) => row[key])
			.filter((value) => Number.isFinite(value));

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

		date.setMinutes(0, 0, 0);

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

	// Neuestes Pflanzenbild
	const [imageRows] = await db.execute(`
		SELECT
			id,
			captured_at,
			file_name,
			file_path
		FROM images
		ORDER BY captured_at DESC
		LIMIT 1
	`);

	const latestImage =
		imageRows.length > 0 ? imageRows[0] : null;

	// Neueste Pflanzengesundheitsbewertung
	const [healthRows] = await db.execute(`
		SELECT
			images.id AS image_id,
			images.captured_at,

			vision_analysis.leaf_area_cm2,
			vision_analysis.canopy_cover_pct,
			vision_analysis.greenness_index,
			vision_analysis.yellow_fraction_pct,

			health_assessments.health_score,
			health_assessments.health_category,
			health_assessments.health_category_de,
			health_assessments.health_category_en,
			health_assessments.health_category_sq,

			health_assessments.health_trend_24h,

			health_assessments.health_warnings,
			health_assessments.health_warnings_de,
			health_assessments.health_warnings_en,
			health_assessments.health_warnings_sq,

			health_assessments.computed_at

		FROM health_assessments

		JOIN images
			ON images.id = health_assessments.image_id

		LEFT JOIN vision_analysis
			ON vision_analysis.image_id = images.id

		ORDER BY health_assessments.computed_at DESC
		LIMIT 1
	`);

	const plantHealth =
		healthRows.length > 0 ? healthRows[0] : null;

	if (plantHealth) {
		plantHealth.health_category =
			plantHealth['health_category_' + language] ??
			plantHealth.health_category;

		plantHealth.health_warnings =
			plantHealth['health_warnings_' + language] ??
			plantHealth.health_warnings;
	}

	// Letzte Aktivitäten: vorhandene Warnmeldungen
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
		ORDER BY created_at DESC
		LIMIT 5
	`);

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

		latestAlert: alerts.length > 0 ? alerts[0] : null,

		chartHistory,
		chartEnd,
		hasRecentData,
		lightHistory,

		latestImage,
		plantHealth,
		activities
	};
}