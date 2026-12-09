const fields = [
	'air_temp_c',
	'air_humidity_pct',
	'soil_moisture_pct',
	'soil_temp_c',
	'light_lux',
	'dli_est_mol'
];

function valid(value) {
	return value != null && Number.isFinite(Number(value));
}

// Statistik aus Originalmessungen

function calculateStatistics(rows) {
	const statistics = {};

	for (const field of fields) {
		const values = rows
			.map(row => row[field])
			.filter(valid)
			.map(Number);

		statistics[field] = {
			min: values.length
				? values.reduce((min, value) => Math.min(min, value))
				: null,

			max: values.length
				? values.reduce((max, value) => Math.max(max, value))
				: null,

			avg: values.length
				? values.reduce((sum, value) => sum + value, 0) / values.length
				: null
		};
	}

	return statistics;
}

// Messwerte nach Zeitintervall gruppieren

function aggregateRows(rows, minutes) {
	if (minutes === 0) {
		return rows.map(row => ({ ...row, count: 1 }));
	}

	const groups = {};
	const interval = minutes * 60000;

	for (const row of rows) {
		const time = new Date(row.measured_at).getTime();

		if (!Number.isFinite(time)) continue;

		const key = Math.floor(time / interval) * interval;

		if (!groups[key]) {
			groups[key] = [];
		}

		groups[key].push(row);
	}

	return Object.entries(groups)
		.map(([time, measurements]) => {
			const result = {
				measured_at: new Date(Number(time)).toISOString(),
				count: measurements.length
			};

			for (const field of fields) {
				const values = measurements
					.map(row => row[field])
					.filter(valid)
					.map(Number);

				if (!values.length) {
					result[field] = null;
				} else if (field === 'dli_est_mol') {
					result[field] = values[values.length - 1];
				} else {
					result[field] =
						values.reduce((sum, value) => sum + value, 0) /
						values.length;
				}
			}

			return result;
		})
		.sort((a, b) => new Date(a.measured_at) - new Date(b.measured_at));
}

export async function load({ fetch, url }) {
	const days = {
		'24h': 1,
		'7d': 7,
		'30d': 30
	};

	const defaults = {
		'24h': 5,
		'7d': 30,
		'30d': 120,
		custom: 30
	};

	let period = url.searchParams.get('period') || '24h';

	if (!['24h', '7d', '30d', 'custom'].includes(period)) {
		period = '24h';
	}

	let aggregation = Number(url.searchParams.get('aggregation'));

	if (
		![0, 1, 5, 15, 30, 60, 120, 1440].includes(aggregation) ||
		!url.searchParams.has('aggregation')
	) {
		aggregation = defaults[period];
	}

	let to = new Date();

	let from = new Date(
		to.getTime() - (days[period] || 1) * 86400000
	);

	let history = [];
	let statistics = calculateStatistics([]);
	let totalMeasurements = 0;
	let firstMeasurement = null;
	let lastMeasurement = null;
	let error = null;

	if (period === 'custom') {
		const start = new Date(url.searchParams.get('from') || '');
		const end = new Date(url.searchParams.get('to') || '');

		if (
			!Number.isFinite(start.getTime()) ||
			!Number.isFinite(end.getTime()) ||
			start >= end
		) {
			error = 'invalid_range';
		} else if (end - start > 31 * 86400000) {
			error = 'range_too_large';
		} else {
			from = start;
			to = end;
		}
	}

	if (!error) {
		try {
			const params = new URLSearchParams({
				from: from.toISOString(),
				to: to.toISOString()
			});

			const response = await fetch(`/api/v1/telemetry?${params}`);

			if (!response.ok) {
				throw new Error('Messwerte konnten nicht geladen werden');
			}

			let rows = await response.json();

			if (!Array.isArray(rows)) {
				throw new Error('Ungültige Messwerte');
			}

			rows = rows
				.filter(row => Number.isFinite(new Date(row.measured_at).getTime()))
				.sort((a, b) => new Date(a.measured_at) - new Date(b.measured_at));

			if (rows.length) {
				const deviceId = rows[rows.length - 1].device_id;

				rows = rows.filter(row => row.device_id === deviceId);

				firstMeasurement = rows[0].measured_at;
				lastMeasurement = rows[rows.length - 1].measured_at;
			}

			totalMeasurements = rows.length;
			statistics = calculateStatistics(rows);
			history = aggregateRows(rows, aggregation);

		} catch (err) {
			console.error(err);
			error = 'loading_failed';
		}
	}

	return {
		period,
		aggregation,
		from: from.toISOString(),
		to: to.toISOString(),
		history,
		statistics,
		totalMeasurements,
		firstMeasurement,
		lastMeasurement,
		error
	};
}