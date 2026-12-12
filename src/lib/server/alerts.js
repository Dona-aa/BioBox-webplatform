import { db } from '$lib/server/db.js';

// Vorläufige Grenzwerte für den Testbetrieb
const tolerances = {
	temperature: 3,
	humidity: 10,
	soilMoisture: 10,
	dli: 2
};

const maxMeasurementAge = 120;
const maxImageAge = 7200;
const minHealthScore = 60;

// Messwert überprüfen
function valid(value) {
	return value !== null &&
		value !== undefined &&
		value !== '' &&
		Number.isFinite(Number(value));
}

// JSON-Daten lesen
function parseJSON(value) {
	try {
		return typeof value === 'string'
			? JSON.parse(value)
			: value;
	} catch {
		return null;
	}
}

// Aktualität überprüfen
function isFresh(row, maxAge) {
	return row !== null &&
		row !== undefined &&
		valid(row.age_seconds) &&
		Number(row.age_seconds) >= 0 &&
		Number(row.age_seconds) <= maxAge;
}

// Warnung erstellen oder auflösen
async function updateAlert(connection, deviceId, alert, active) {

	// Unbekannter Zustand
	if (active === null) return;

	if (active) {
		const [existing] = await connection.execute(
			`SELECT id
			 FROM alerts
			 WHERE device_id = ?
			 AND alert_type = ?
			 AND is_resolved = FALSE`,
			[deviceId, alert.type]
		);

		// Doppelte aktive Warnungen vermeiden
		if (existing.length > 0) return;

		await connection.execute(
			`INSERT INTO alerts (
				device_id,
				alert_type,
				severity,
				message,
				message_de,
				message_en,
				message_sq,
				is_resolved
			)
			VALUES (?, ?, ?, ?, ?, ?, ?, FALSE)`,
			[
				deviceId,
				alert.type,
				alert.severity,
				alert.de,
				alert.de,
				alert.en,
				alert.sq
			]
		);

	} else {

		// Warnung automatisch auflösen
		await connection.execute(
			`UPDATE alerts
			 SET is_resolved = TRUE,
			     resolved_at = UTC_TIMESTAMP(3)
			 WHERE device_id = ?
			 AND alert_type = ?
			 AND is_resolved = FALSE`,
			[deviceId, alert.type]
		);
	}
}

// Untere und obere Grenzwerte überprüfen
async function checkRange(
	connection,
	deviceId,
	value,
	target,
	tolerance,
	lowAlert,
	highAlert
) {
	if (!valid(value) || !valid(target)) return;

	const measurement = Number(value);
	const targetValue = Number(target);

	await updateAlert(
		connection,
		deviceId,
		lowAlert,
		measurement < targetValue - tolerance
	);

	await updateAlert(
		connection,
		deviceId,
		highAlert,
		measurement > targetValue + tolerance
	);
}

// Sensorzustände überprüfen
async function checkSensors(connection, deviceId, measurement) {

	const health = parseJSON(measurement.sensor_health);

	if (!health || typeof health !== 'object') return;

	const sensors = [
		'bme280',
		'soil_sensor',
		'light_sensor'
	];

	const problems = sensors.filter(sensor =>
		typeof health[sensor] === 'string' &&
		health[sensor].toLowerCase() !== 'ok'
	);

	const allKnown = sensors.every(sensor =>
		typeof health[sensor] === 'string'
	);

	const sensorNames = problems.join(', ');

	await updateAlert(connection, deviceId, {
		type: 'sensor_error',
		severity: 'warning',
		de: `Sensorzustand überprüfen: ${sensorNames}`,
		en: `Check sensor status: ${sensorNames}`,
		sq: `Kontrollo gjendjen e sensorëve: ${sensorNames}`
	}, problems.length > 0
		? true
		: allKnown ? false : null
	);
}

// DLI überprüfen
async function checkDLI(
	connection,
	deviceId,
	measurement,
	targets,
	health
) {
	if (
		!valid(measurement.dli_est_mol) ||
		!valid(targets.dli_target_mol) ||
		health?.light_sensor !== 'ok'
	) return;

	const dli = Number(measurement.dli_est_mol);
	const target = Number(targets.dli_target_mol);

	// Zu hohe Tageslichtmenge kann sofort erkannt werden
	await updateAlert(connection, deviceId, {
		type: 'dli_high',
		severity: 'warning',
		de: 'Die tägliche Lichtmenge liegt über dem Zielbereich.',
		en: 'The daily light amount is above the target range.',
		sq: 'Sasia ditore e dritës është mbi intervalin e synuar.'
	}, dli > target + tolerances.dli);

	// Niedrige DLI-Werte erst nach Abschluss
	// des Beleuchtungszeitraums bewerten.
	// Wird später mit der Lichtsteuerung verbunden.
}

// Computer Vision und Plant Health überprüfen
async function checkPlantAnalysis(connection, deviceId) {

	const [rows] = await connection.execute(
		`SELECT
			images.id,
			images.captured_at,
			vision_analysis.usable,
			TIMESTAMPDIFF(
				SECOND,
				images.captured_at,
				UTC_TIMESTAMP(3)
			) AS age_seconds,
			health_assessments.health_score,
			health_assessments.health_status,
			health_references.approved_at
		 FROM images
		 LEFT JOIN vision_analysis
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
		 LIMIT 1`,
		[deviceId]
	);

	const analysis = rows[0] ?? null;

	// Historische Bilder nicht als aktuelle
	// Pflanzenprobleme interpretieren
	if (!isFresh(analysis, maxImageAge)) return;

	// Bildqualität überprüfen
	await updateAlert(connection, deviceId, {
		type: 'image_quality_low',
		severity: 'warning',
		de: 'Die aktuelle Pflanzenaufnahme ist für die Analyse nicht verwendbar.',
		en: 'The current plant image cannot be used for analysis.',
		sq: 'Imazhi aktual i bimës nuk mund të përdoret për analizë.'
	}, valid(analysis.usable)
		? Number(analysis.usable) === 0
		: null
	);

	// Plant Health nur bei verwendbarer Aufnahme
	// und freigegebener Referenz bewerten
	if (
		Number(analysis.usable) !== 1 ||
		!valid(analysis.health_score) ||
		!analysis.approved_at ||
		analysis.health_status === 'provisional_reference'
	) return;

	await updateAlert(connection, deviceId, {
		type: 'plant_health_low',
		severity: 'warning',
		de: 'Der relative Health Score liegt unter dem Testgrenzwert. Bitte überprüfe die Pflanze.',
		en: 'The relative health score is below the test threshold. Please inspect the plant.',
		sq: 'Vlerësimi relativ i shëndetit është nën kufirin testues. Kontrollo bimën.'
	}, Number(analysis.health_score) < minHealthScore);
}

// Automatische Warnungserkennung
export async function generateAlerts() {

	const connection = await db.getConnection();

	try {
		await connection.beginTransaction();

		// Ausschließlich das Testgerät verwenden
		const [devices] = await connection.execute(
			`SELECT id, software_estop_active
			 FROM devices
			 WHERE device_code = ?
			 FOR UPDATE`,
			['biobox-sim-01']
		);

		if (devices.length === 0) {
			await connection.rollback();
			return;
		}

		const device = devices[0];

		// Neueste Sensordaten laden
		const [measurements] = await connection.execute(
			`SELECT *,
			 TIMESTAMPDIFF(
				SECOND,
				measured_at,
				UTC_TIMESTAMP(3)
			 ) AS age_seconds
			 FROM sensor_measurements
			 WHERE device_id = ?
			 ORDER BY measured_at DESC, id DESC
			 LIMIT 1`,
			[device.id]
		);

		const measurement = measurements[0] ?? null;

		// Aktuelle Zielwerte laden
		const [targetRows] = await connection.execute(
			`SELECT *
			 FROM control_targets
			 WHERE device_id = ?`,
			[device.id]
		);

		const targets = targetRows[0] ?? null;

		// Hardwarestatus laden
		const [states] = await connection.execute(
			`SELECT estop_active,
			 TIMESTAMPDIFF(
				SECOND,
				reported_at,
				UTC_TIMESTAMP(3)
			 ) AS age_seconds
			 FROM actuator_states
			 WHERE device_id = ?
			 ORDER BY reported_at DESC
			 LIMIT 1`,
			[device.id]
		);

		const hardware = states[0] ?? null;

		const measurementFresh = isFresh(
			measurement,
			maxMeasurementAge
		);

		const hardwareFresh = isFresh(
			hardware,
			maxMeasurementAge
		);

		// Fehlende oder veraltete Sensordaten
		await updateAlert(connection, device.id, {
			type: 'device_offline',
			severity: 'warning',
			de: 'Keine aktuellen Sensordaten verfügbar.',
			en: 'No current sensor data available.',
			sq: 'Nuk ka të dhëna aktuale nga sensorët.'
		}, !measurementFresh);

		// Software Not-Aus
		await updateAlert(connection, device.id, {
			type: 'software_estop_active',
			severity: 'warning',
			de: 'Software Not-Aus aktiv. Die Teststeuerung ist gesperrt.',
			en: 'Software emergency stop active. Test controls are locked.',
			sq: 'Ndalimi emergjent i softuerit është aktiv. Kontrolli testues është bllokuar.'
		}, Number(device.software_estop_active) === 1);

		// Hardware Not-Aus
		await updateAlert(connection, device.id, {
			type: 'hardware_estop_active',
			severity: 'critical',
			de: 'Das Gerät hat einen aktiven Hardware-Not-Aus gemeldet.',
			en: 'The device has reported an active hardware emergency stop.',
			sq: 'Pajisja ka raportuar një ndalim emergjent aktiv.'
		}, hardwareFresh
			? Number(hardware.estop_active) === 1
			: null
		);

		// Sensordaten nur auswerten, wenn sie aktuell sind
		if (measurementFresh) {

			const health = parseJSON(measurement.sensor_health);

			await checkSensors(
				connection,
				device.id,
				measurement
			);

			if (targets) {

				// Lufttemperatur
				if (health?.bme280 === 'ok') {

					await checkRange(
						connection,
						device.id,
						measurement.air_temp_c,
						targets.air_temp_target_c,
						tolerances.temperature,
						{
							type: 'air_temperature_low',
							severity: 'warning',
							de: 'Die Lufttemperatur liegt unter dem Zielbereich.',
							en: 'Air temperature is below the target range.',
							sq: 'Temperatura e ajrit është nën intervalin e synuar.'
						},
						{
							type: 'air_temperature_high',
							severity: 'warning',
							de: 'Die Lufttemperatur liegt über dem Zielbereich.',
							en: 'Air temperature is above the target range.',
							sq: 'Temperatura e ajrit është mbi intervalin e synuar.'
						}
					);

					// Luftfeuchtigkeit
					await checkRange(
						connection,
						device.id,
						measurement.air_humidity_pct,
						targets.air_humidity_target_pct,
						tolerances.humidity,
						{
							type: 'air_humidity_low',
							severity: 'warning',
							de: 'Die Luftfeuchtigkeit ist zu niedrig.',
							en: 'Air humidity is too low.',
							sq: 'Lagështia e ajrit është shumë e ulët.'
						},
						{
							type: 'air_humidity_high',
							severity: 'warning',
							de: 'Die Luftfeuchtigkeit ist zu hoch.',
							en: 'Air humidity is too high.',
							sq: 'Lagështia e ajrit është shumë e lartë.'
						}
					);
				}

				// Bodenfeuchtigkeit
				if (health?.soil_sensor === 'ok') {

					await checkRange(
						connection,
						device.id,
						measurement.soil_moisture_pct,
						targets.soil_moisture_target_pct,
						tolerances.soilMoisture,
						{
							type: 'soil_moisture_low',
							severity: 'warning',
							de: 'Die Bodenfeuchtigkeit ist zu niedrig.',
							en: 'Soil moisture is too low.',
							sq: 'Lagështia e tokës është shumë e ulët.'
						},
						{
							type: 'soil_moisture_high',
							severity: 'warning',
							de: 'Die Bodenfeuchtigkeit ist zu hoch.',
							en: 'Soil moisture is too high.',
							sq: 'Lagështia e tokës është shumë e lartë.'
						}
					);
				}

				// Tageslichtmenge
				await checkDLI(
					connection,
					device.id,
					measurement,
					targets,
					health
				);
			}
		}

		// Pflanzenanalyse unabhängig von Sensordaten
		// überprüfen
		await checkPlantAnalysis(
			connection,
			device.id
		);

		await connection.commit();

	} catch (error) {

		await connection.rollback();

		console.error(
			'Fehler bei der Warnungserkennung:',
			error
		);

		throw error;

	} finally {
		connection.release();
	}
}