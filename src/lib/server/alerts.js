import { db } from '$lib/server/db.js';

// Vorläufige Toleranzen für den Testbetrieb
const tolerances = {
	temperature: 3,
	humidity: 10,
	soilMoisture: 10
};

const maxMeasurementAge = 120;

// Messwert überprüfen
function valid(value) {
	return value !== null &&
		value !== undefined &&
		value !== '' &&
		Number.isFinite(Number(value));
}

// Warnung erstellen oder automatisch auflösen
async function updateAlert(connection, deviceId, alert, active) {
	// Bei unbekanntem Zustand nichts verändern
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

		// Aktuellen Hardwarestatus laden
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

		// Aktualität der Sensordaten prüfen
		const measurementFresh =
			measurement !== null &&
			Number(measurement.age_seconds) >= 0 &&
			Number(measurement.age_seconds) <= maxMeasurementAge;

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
		const hardwareFresh =
			hardware !== null &&
			Number(hardware.age_seconds) >= 0 &&
			Number(hardware.age_seconds) <= maxMeasurementAge;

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

		// Nur aktuelle Sensordaten auswerten
		if (measurementFresh && targets) {

			// Lufttemperatur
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

			// Bodenfeuchtigkeit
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

		await connection.commit();

	} catch (error) {
		await connection.rollback();
		console.error('Fehler bei der Warnungserkennung:', error);
		throw error;

	} finally {
		connection.release();
	}
}