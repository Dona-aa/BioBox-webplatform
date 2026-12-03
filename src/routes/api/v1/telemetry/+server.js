import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db.js';

// Each sensor value can be a number in its allowed range or null.
const measurementRanges = {
	air_temp_c: [-10, 60],
	air_humidity_pct: [0, 100],
	soil_moisture_pct: [0, 100],
	soil_temp_c: [-10, 60],
	light_lux: [0, 200000],
	dli_est_mol: [0, 80]
};

const allowedSensorStates = ['ok', 'stale', 'fault', 'uncalibrated'];

function isValidSensorHealth(deviceId, health) {
	if (health === null || typeof health !== 'object' || Array.isArray(health)) {
		return false;
	}

	// Grid's demo sends three sensor states.
	const validDemoHealth =
		deviceId === 'biobox-sim-01' &&
		allowedSensorStates.includes(health.bme280) &&
		allowedSensorStates.includes(health.soil_sensor) &&
		allowedSensorStates.includes(health.light_sensor);

	if (validDemoHealth) {
		return true;
	}

	// The full format includes four sensor states and three diagnostic counters.
	return (
		allowedSensorStates.includes(health.bme280) &&
		allowedSensorStates.includes(health.ds18b20) &&
		allowedSensorStates.includes(health.veml7700) &&
		allowedSensorStates.includes(health.soil) &&
		Number.isInteger(health.i2c_recoveries) &&
		health.i2c_recoveries >= 0 &&
		Number.isInteger(health.buffer_dropped) &&
		health.buffer_dropped >= 0 &&
		Number.isInteger(health.uptime_s) &&
		health.uptime_s >= 0
	);
}

function formatMeasurement(row) {
	const measurement = {
		device_id: row.device_code,
		measured_at: new Date(row.measured_at).toISOString(),
		sensor_health: row.sensor_health
	};

	for (const field of Object.keys(measurementRanges)) {
		measurement[field] = row[field] === null ? null : Number(row[field]);
	}

	return measurement;
}

export async function GET({ url }) {
	try {
		const from = url.searchParams.get('from');
		const to = url.searchParams.get('to');

		const selectMeasurements = `
			SELECT
				d.device_code,
				sm.measured_at,
				sm.air_temp_c,
				sm.air_humidity_pct,
				sm.soil_moisture_pct,
				sm.soil_temp_c,
				sm.light_lux,
				sm.dli_est_mol,
				sm.sensor_health
			FROM sensor_measurements sm
			JOIN devices d ON d.id = sm.device_id
		`;

		// With a time range, return the readings from oldest to newest.
		if (from || to) {
			if (!from || !to) {
				return json(
					{ message: 'from und to müssen gemeinsam angegeben werden' },
					{ status: 422 }
				);
			}

			const fromDate = new Date(from);
			const toDate = new Date(to);

			if (
				Number.isNaN(fromDate.getTime()) ||
				Number.isNaN(toDate.getTime()) ||
				fromDate > toDate
			) {
				return json({ message: 'Ungültiger Zeitraum' }, { status: 422 });
			}

			const [rows] = await db.execute(
				`${selectMeasurements}
				 WHERE sm.measured_at BETWEEN ? AND ?
				 ORDER BY sm.measured_at ASC`,
				[fromDate, toDate]
			);

			return json(rows.map(formatMeasurement));
		}

		// Without a time range, return the newest reading.
		const [rows] = await db.execute(
			`${selectMeasurements}
			 ORDER BY sm.measured_at DESC
			 LIMIT 1`
		);

		if (rows.length === 0) {
			return json({ message: 'Keine Sensordaten vorhanden' }, { status: 404 });
		}

		return json(formatMeasurement(rows[0]));
	} catch (error) {
		console.error('Fehler beim Laden der Telemetriedaten:', error);

		return json(
			{ message: 'Telemetriedaten konnten nicht geladen werden' },
			{ status: 500 }
		);
	}
}

export async function POST({ request }) {
	let data;

	try {
		data = await request.json();
	} catch {
		return json({ message: 'Ungültiges JSON' }, { status: 400 });
	}

	if (
		data === null ||
		typeof data !== 'object' ||
		Array.isArray(data) ||
		typeof data.device_id !== 'string' ||
		data.device_id.length === 0 ||
		data.device_id.length > 64 ||
		typeof data.measured_at !== 'string'
	) {
		return json({ message: 'Ungültige Sensordaten' }, { status: 422 });
	}

	for (const [field, [min, max]] of Object.entries(measurementRanges)) {
		const value = data[field];

		if (value === null) continue;

		if (typeof value !== 'number') {
			return json({ message: 'Ungültige Sensordaten' }, { status: 422 });
		}

		if (value < min || value > max) {
			return json(
				{ message: 'Sensordaten außerhalb des gültigen Bereichs' },
				{ status: 422 }
			);
		}
	}

	if (!isValidSensorHealth(data.device_id, data.sensor_health)) {
		return json({ message: 'Ungültiger Sensorstatus' }, { status: 422 });
	}

	const measuredAt = new Date(data.measured_at);

	if (Number.isNaN(measuredAt.getTime())) {
		return json({ message: 'Ungültiger Messzeitpunkt' }, { status: 422 });
	}

	try {
		const [devices] = await db.execute(
			`SELECT id FROM devices WHERE device_code = ? LIMIT 1`,
			[data.device_id]
		);

		if (devices.length === 0) {
			return json({ message: 'Gerät nicht gefunden' }, { status: 400 });
		}

		await db.execute(
			`INSERT INTO sensor_measurements
				(device_id, measured_at, air_temp_c, air_humidity_pct,
				 soil_moisture_pct, soil_temp_c, light_lux, dli_est_mol, sensor_health)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			[
				devices[0].id,
				measuredAt,
				data.air_temp_c,
				data.air_humidity_pct,
				data.soil_moisture_pct,
				data.soil_temp_c,
				data.light_lux,
				data.dli_est_mol,
				JSON.stringify(data.sensor_health)
			]
		);

		return json({ message: 'Sensordaten wurden gespeichert' }, { status: 201 });
	} catch (error) {
		if (error.code === 'ER_DUP_ENTRY') {
			return json({ message: 'Sensordaten wurden bereits gespeichert' });
		}

		console.error('Fehler beim Speichern der Sensordaten:', error);

		return json(
			{ message: 'Sensordaten konnten nicht gespeichert werden' },
			{ status: 500 }
		);
	}
}