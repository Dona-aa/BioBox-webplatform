<script>
	import { goto } from '$app/navigation';
	import Chart from 'chart.js/auto';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	let period = $state(data.period);
	let aggregation = $state(data.aggregation);

	let customFrom = $state(toDateInput(data.from));
	let customTo = $state(toDateInput(data.to));

	let viewMode = $state('overview');
	let selectedDay = $state(toDateInput(data.lastMeasurement || data.to).slice(0, 10));

	let calendarOpen = $state(false);
	let calendarMonth = $state(new Date(`${selectedDay}T12:00:00`));

	let overviewAggregation = $state(data.aggregation);

	let multipleSensors = $state(false);
	let selectedSensors = $state(['air_temp_c']);
	let primarySensor = $state('air_temp_c');

	let chartType = $state('line');
	let showLimits = $state(true);
	let loading = $state(false);
	let filterError = $state('');

	let currentPage = $state(1);
	let descending = $state(true);

	const pageSize = 10;

	function translate(de, en, sq) {
		if (getLocale() === 'en') return en;
		if (getLocale() === 'sq') return sq;

		return de;
	}

	function locale() {
		if (getLocale() === 'en') return 'en-GB';
		if (getLocale() === 'sq') return 'sq-AL';

		return 'de-DE';
	}

	// Sensoren

	let sensors = $derived([
		{
			key: 'air_temp_c',
			label: m.dashboard_air_temperature(),
			short: translate('Lufttemp.', 'Air temp.', 'Temp. e ajrit'),
			unit: '°C',
			color: '#3F704D',
			icon: 'temperature',
			range: [20, 28]
		},
		{
			key: 'air_humidity_pct',
			label: m.dashboard_humidity(),
			short: translate('Luftfeuchte', 'Humidity', 'Lagështia'),
			unit: '%',
			color: '#45858C',
			icon: 'humidity',
			range: [50, 70]
		},
		{
			key: 'soil_moisture_pct',
			label: m.dashboard_soil_moisture(),
			short: translate('Bodenfeuchte', 'Soil moisture', 'Lagështia e tokës'),
			unit: '%',
			color: '#75863E',
			icon: 'soil',
			range: null
		},
		{
			key: 'soil_temp_c',
			label: m.dashboard_soil_temperature(),
			short: translate('Bodentemp.', 'Soil temp.', 'Temp. e tokës'),
			unit: '°C',
			color: '#A56849',
			icon: 'temperature',
			range: [18, 25]
		},
		{
			key: 'light_lux',
			label: m.dashboard_light_level(),
			short: translate('Lichtstärke', 'Light intensity', 'Drita'),
			unit: 'lux',
			color: '#BD8B36',
			icon: 'light',
			range: null
		},
		{
			key: 'dli_est_mol',
			label: 'DLI',
			short: 'DLI',
			unit: m.dashboard_dli_unit(),
			color: '#647F64',
			icon: 'leaf',
			range: null
		}
	]);

	let periods = $derived([
		{
			key: '24h',
			label: translate('Letzte 24 Stunden', 'Last 24 hours', '24 orët e fundit'),
			aggregation: 5
		},
		{
			key: '7d',
			label: translate('Letzte 7 Tage', 'Last 7 days', '7 ditët e fundit'),
			aggregation: 30
		},
		{
			key: '30d',
			label: translate('Letzte 30 Tage', 'Last 30 days', '30 ditët e fundit'),
			aggregation: 120
		},
		{
			key: 'custom',
			label: translate('Benutzerdefiniert', 'Custom range', 'E personalizuar'),
			aggregation: 0
		}
	]);

	let aggregationOptions = $derived([
		{
			value: 0,
			label: translate('Originalmesswerte', 'Raw measurements', 'Matjet origjinale')
		},
		{
			value: 1,
			label: translate('Ø pro Minute', 'Average per minute', 'Mesatarja për minutë')
		},
		{
			value: 5,
			label: translate('Ø alle 5 Minuten', 'Average every 5 minutes', 'Mesatarja çdo 5 minuta')
		},
		{
			value: 15,
			label: translate('Ø alle 15 Minuten', 'Average every 15 minutes', 'Mesatarja çdo 15 minuta')
		},
		{
			value: 30,
			label: translate('Ø alle 30 Minuten', 'Average every 30 minutes', 'Mesatarja çdo 30 minuta')
		},
		{
			value: 60,
			label: translate('Ø pro Stunde', 'Hourly average', 'Mesatarja për orë')
		},
		{
			value: 120,
			label: translate('Ø alle 2 Stunden', 'Average every 2 hours', 'Mesatarja çdo 2 orë')
		},
		{
			value: 1440,
			label: translate('Ø pro Tag', 'Daily average', 'Mesatarja ditore')
		}
	]);

	let activeSensors = $derived(
		sensors.filter(sensor => selectedSensors.includes(sensor.key))
	);

	let activeSensor = $derived(
		sensors.find(sensor => sensor.key === primarySensor) || sensors[0]
	);

	let history = $derived(data.history || []);

	let aggregationLabel = $derived(
		aggregationOptions.find(option => option.value === data.aggregation)?.label
	);

	let dataCoverage = $derived(
		data.firstMeasurement && data.lastMeasurement
			? (new Date(data.lastMeasurement) - new Date(data.firstMeasurement)) /
				(new Date(data.to) - new Date(data.from)) * 100
			: 0
	);

	// Formatierung

	function valid(value) {
		return value != null && Number.isFinite(Number(value));
	}

	function formatValue(value, unit = '', digits = 1) {
		if (!valid(value)) return '–';

		const number = Number(value).toLocaleString(locale(), {
			maximumFractionDigits: digits
		});

		return unit ? `${number} ${unit}` : number;
	}

	function formatDate(value) {
		return new Date(value).toLocaleDateString(locale(), {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});
	}

	function formatTime(value, seconds = false) {
		return new Date(value).toLocaleTimeString(locale(), {
			hour: '2-digit',
			minute: '2-digit',
			hour12: false,
			...(seconds ? { second: '2-digit' } : {})
		});
	}

	function formatDateTime(value) {
		return `${formatDate(value)} · ${formatTime(value, true)}`;
	}

	function toDateInput(value) {
		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '';

		return new Date(
			date.getTime() - date.getTimezoneOffset() * 60000
		).toISOString().slice(0, 16);
	}

	// Kalender

	let today = $derived(toDateInput(new Date()).slice(0, 10));

	let weekdays = $derived(
		getLocale() === 'en'
			? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
			: getLocale() === 'sq'
				? ['Hë', 'Ma', 'Më', 'En', 'Pr', 'Sh', 'Di']
				: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']
	);

	let calendarDays = $derived.by(() => {
		const year = calendarMonth.getFullYear();
		const month = calendarMonth.getMonth();

		const firstDay = new Date(year, month, 1);
		const offset = (firstDay.getDay() + 6) % 7;
		const daysInMonth = new Date(year, month + 1, 0).getDate();

		const days = [];

		for (let i = 0; i < offset; i++) {
			days.push(null);
		}

		for (let day = 1; day <= daysInMonth; day++) {
			days.push({
				number: day,
				date: toDateInput(
					new Date(year, month, day, 12)
				).slice(0, 10)
			});
		}

		return days;
	});

	function openCalendar() {
		if (calendarOpen || loading) return;

		const day = viewMode === 'day'
			? selectedDay
			: toDateInput(data.lastMeasurement || data.to).slice(0, 10);

		calendarMonth = new Date(`${day}T12:00:00`);
		calendarOpen = true;
	}

	function moveMonth(direction) {
		calendarMonth = new Date(
			calendarMonth.getFullYear(),
			calendarMonth.getMonth() + direction,
			1,
			12
		);
	}

	function closeCalendar(event) {
		if (event.key === 'Escape') {
			calendarOpen = false;
		}
	}

	async function selectDay(day) {
		if (loading || day > today) return;

		if (viewMode === 'overview') {
			overviewAggregation = aggregation;
			aggregation = 0;
		}

		selectedDay = day;
		viewMode = 'day';
		calendarOpen = false;

		await loadDay();
	}

	// Sensorauswahl

	function selectSensor(key) {
		if (!multipleSensors) {
			selectedSensors = [key];
			primarySensor = key;
			return;
		}

		if (selectedSensors.includes(key)) {
			if (selectedSensors.length === 1) return;

			selectedSensors = selectedSensors.filter(
				sensor => sensor !== key
			);

			if (primarySensor === key) {
				primarySensor = selectedSensors[0];
			}
		} else {
			selectedSensors = [...selectedSensors, key];
			primarySensor = key;
		}
	}

	function toggleMultipleSensors() {
		multipleSensors = !multipleSensors;

		if (!multipleSensors) {
			selectedSensors = [primarySensor];
		}
	}

	// Filter

	function selectPeriod(option) {
		period = option.key;
		aggregation = option.aggregation;

		if (period !== 'custom') {
			applyFilters();
		}
	}

	function changeAggregation(event) {
		aggregation = Number(event.currentTarget.value);

		if (viewMode === 'day') {
			loadDay();
		} else if (period !== 'custom') {
			applyFilters();
		}
	}

	async function applyFilters() {
		if (loading) return;

		filterError = '';

		const params = new URLSearchParams({
			period,
			aggregation: String(aggregation)
		});

		if (period === 'custom') {
			const from = new Date(customFrom);
			const to = new Date(customTo);

			if (
				!Number.isFinite(from.getTime()) ||
				!Number.isFinite(to.getTime()) ||
				from >= to
			) {
				filterError = translate(
					'Ungültiger Zeitraum.',
					'Invalid time range.',
					'Periudhë e pavlefshme.'
				);

				return;
			}

			if (to - from > 31 * 86400000) {
				filterError = translate(
					'Maximal 31 Tage auswählen.',
					'Select a maximum of 31 days.',
					'Zgjidh maksimumi 31 ditë.'
				);

				return;
			}

			params.set('from', from.toISOString());
			params.set('to', to.toISOString());
		}

		await loadMeasurements(params);
	}

	async function loadMeasurements(params) {
		loading = true;
		currentPage = 1;

		try {
			await goto(`/verlauf?${params}`, {
				noScroll: true,
				keepFocus: true
			});
		} finally {
			loading = false;
		}
	}

	function showOverview() {
		if (loading) return;

		calendarOpen = false;

		if (viewMode === 'overview') return;

		viewMode = 'overview';
		aggregation = overviewAggregation;

		applyFilters();
	}

	// Tagesansicht

	async function loadDay() {
		if (loading || !selectedDay) return;

		filterError = '';

		const from = new Date(`${selectedDay}T00:00:00`);

		const to = new Date(from);
		to.setDate(to.getDate() + 1);
		to.setMilliseconds(-1);

		const params = new URLSearchParams({
			period: 'custom',
			aggregation: String(aggregation),
			from: from.toISOString(),
			to: to.toISOString()
		});

		await loadMeasurements(params);
	}

	function moveDay(direction) {
		const date = new Date(`${selectedDay}T12:00:00`);

		date.setDate(date.getDate() + direction);

		const nextDay = toDateInput(date).slice(0, 10);

		if (nextDay > today) return;

		selectedDay = nextDay;

		loadDay();
	}

	function resetFilters() {
		viewMode = 'overview';
		calendarOpen = false;

		period = '24h';
		aggregation = 5;
		overviewAggregation = 5;

		multipleSensors = false;
		selectedSensors = ['air_temp_c'];
		primarySensor = 'air_temp_c';

		chartType = 'line';
		showLimits = true;
		descending = true;

		applyFilters();
	}

	// Tabelle

	let sortedHistory = $derived(
		descending ? [...history].reverse() : history
	);

	let totalPages = $derived(
		Math.max(1, Math.ceil(history.length / pageSize))
	);

	let visibleRows = $derived(
		sortedHistory.slice(
			(currentPage - 1) * pageSize,
			currentPage * pageSize
		)
	);

	// CSV Export

	function exportCSV() {
		const headers = [
			translate('Zeit', 'Time', 'Koha'),

			...sensors.map(
				sensor => `${sensor.label} (${sensor.unit})`
			),

			translate('Anzahl Messungen', 'Reading count', 'Numri i matjeve')
		];

		const rows = history.map(row => [
			row.measured_at,

			...sensors.map(sensor =>
				valid(row[sensor.key])
					? Number(row[sensor.key]).toFixed(2).replace('.', ',')
					: ''
			),

			row.count
		]);

		const csv = [headers, ...rows]
			.map(row => row.join(';'))
			.join('\r\n');

		const blob = new Blob(['\uFEFF', csv], {
			type: 'text/csv;charset=utf-8;'
		});

		const url = URL.createObjectURL(blob);
		const link = document.createElement('a');

		link.href = url;

		link.download = viewMode === 'day'
			? `BioBox-Tagesverlauf-${selectedDay}.csv`
			: `BioBox-Verlauf-${data.period}.csv`;

		document.body.appendChild(link);
		link.click();
		link.remove();

		URL.revokeObjectURL(url);
	}

	// Chart.js

	function chartAction(canvas, config) {
		let chart = new Chart(canvas, config);

		return {
			update(newConfig) {
				if (chart.config.type !== newConfig.type) {
					chart.destroy();
					chart = new Chart(canvas, newConfig);
				} else {
					chart.hoverX = null;
					chart.data = newConfig.data;
					chart.options = newConfig.options;
					chart.update('none');
				}
			},

			destroy() {
				chart.destroy();
			}
		};
	}

	// Optimalbereich

	const optimalRangePlugin = {
		id: 'optimalRange',

		beforeDatasetsDraw(chart, args, options) {
			if (!options.range) return;

			const { ctx, chartArea, scales } = chart;
			const axis = scales[options.axis];

			if (!axis) return;

			const top = Math.max(
				chartArea.top,
				axis.getPixelForValue(options.range[1])
			);

			const bottom = Math.min(
				chartArea.bottom,
				axis.getPixelForValue(options.range[0])
			);

			if (bottom <= top) return;

			ctx.save();

			ctx.fillStyle = 'rgba(117, 150, 92, 0.13)';

			ctx.fillRect(
				chartArea.left,
				top,
				chartArea.width,
				bottom - top
			);

			ctx.strokeStyle = '#91A77D';
			ctx.lineWidth = 1;
			ctx.setLineDash([5, 4]);

			for (const value of options.range) {
				const y = axis.getPixelForValue(value);

				if (y >= chartArea.top && y <= chartArea.bottom) {
					ctx.beginPath();
					ctx.moveTo(chartArea.left, y);
					ctx.lineTo(chartArea.right, y);
					ctx.stroke();
				}
			}

			ctx.restore();
		}
	};

	// Messlücken

	const gapPlugin = {
		id: 'measurementGaps',

		afterDatasetsDraw(chart, args, options) {
			if (chart.config.type !== 'line' || !options.enabled) return;

			const { ctx, chartArea, scales } = chart;

			ctx.save();

			ctx.beginPath();

			ctx.rect(
				chartArea.left,
				chartArea.top,
				chartArea.width,
				chartArea.height
			);

			ctx.clip();

			for (const dataset of chart.data.datasets) {
				const points = dataset.data.filter(
					point => valid(point.y)
				);

				const axis = scales[dataset.yAxisID];

				ctx.strokeStyle = `${dataset.borderColor}80`;
				ctx.lineWidth = 1.5;
				ctx.setLineDash([5, 5]);

				for (let i = 0; i < points.length - 1; i++) {
					const a = points[i];
					const b = points[i + 1];

					if (b.x - a.x <= dataset.maximumGap) continue;

					ctx.beginPath();

					ctx.moveTo(
						scales.x.getPixelForValue(a.x),
						axis.getPixelForValue(a.y)
					);

					ctx.lineTo(
						scales.x.getPixelForValue(b.x),
						axis.getPixelForValue(b.y)
					);

					ctx.stroke();
				}
			}

			ctx.restore();
		}
	};

	// Kontinuierlicher Hover

	const crosshairPlugin = {
		id: 'crosshair',

		afterEvent(chart, args) {
			if (chart.config.type !== 'line') return;

			const event = args.event;
			const area = chart.chartArea;

			if (!area) return;

			chart.hoverX =
				event.type !== 'mouseout' &&
				event.x >= area.left &&
				event.x <= area.right &&
				event.y >= area.top &&
				event.y <= area.bottom
					? event.x
					: null;

			args.changed = true;
		},

		afterDraw(chart) {
			if (chart.config.type !== 'line' || chart.hoverX == null) return;

			const { ctx, chartArea, scales } = chart;

			const x = chart.hoverX;
			const time = scales.x.getValueForPixel(x);

			const values = [];
			let missingData = false;

			for (const dataset of chart.data.datasets) {
				const points = dataset.data;

				let value = null;
				let estimated = false;

				const exact = points.find(point =>
					valid(point.y) &&
					Math.abs(point.x - time) < 1
				);

				if (exact) {
					value = exact.y;
				} else {
					for (let i = 0; i < points.length - 1; i++) {
						const a = points[i];
						const b = points[i + 1];

						if (
							time >= a.x &&
							time <= b.x &&
							b.x > a.x
						) {
							if (
								b.x - a.x > dataset.maximumGap ||
								!valid(a.y) ||
								!valid(b.y)
							) {
								missingData = true;
								break;
							}

							const progress =
								(time - a.x) / (b.x - a.x);

							value = a.y + progress * (b.y - a.y);
							estimated = true;

							break;
						}
					}
				}

				if (value == null) continue;

				values.push({
					text: `${dataset.label}: ${
						estimated ? '≈ ' : ''
					}${formatValue(value, dataset.unit)}`,

					color: dataset.borderColor,

					y: scales[dataset.yAxisID].getPixelForValue(value)
				});
			}

			if (!values.length && !missingData) return;

			ctx.save();

			// Vertikale Hilfslinie

			ctx.beginPath();
			ctx.strokeStyle = '#879582';
			ctx.lineWidth = 1;
			ctx.setLineDash([4, 4]);

			ctx.moveTo(x, chartArea.top);
			ctx.lineTo(x, chartArea.bottom);
			ctx.stroke();

			ctx.setLineDash([]);

			// Messpunkte

			for (const value of values) {
				if (
					value.y < chartArea.top ||
					value.y > chartArea.bottom
				) continue;

				ctx.beginPath();
				ctx.arc(x, value.y, 4, 0, Math.PI * 2);

				ctx.fillStyle = value.color;
				ctx.fill();

				ctx.strokeStyle = '#FFFFFF';
				ctx.lineWidth = 1.5;
				ctx.stroke();
			}

			// Tooltip

			const title = formatDateTime(time);

			const lines = values.map(value => value.text);

			if (missingData) {
				lines.push(
					translate(
						'Fehlende Messwerte',
						'Missing measurements',
						'Matje që mungojnë'
					)
				);
			}

			ctx.font = '13px "Instrument Sans"';

			const width = Math.min(
				chart.width - 10,
				Math.max(
					190,
					ctx.measureText(title).width + 24,
					...lines.map(
						text => ctx.measureText(text).width + 40
					)
				)
			);

			const height = 42 + lines.length * 24;

			let boxX = x + 12;

			if (boxX + width > chart.width - 5) {
				boxX = x - width - 12;
			}

			boxX = Math.max(5, boxX);

			const boxY = Math.max(
				5,
				Math.min(
					chartArea.top + 8,
					chart.height - height - 5
				)
			);

			ctx.fillStyle = '#263D2D';

			ctx.beginPath();
			ctx.roundRect(boxX, boxY, width, height, 6);
			ctx.fill();

			ctx.textAlign = 'left';
			ctx.textBaseline = 'middle';

			ctx.fillStyle = '#FFFFFF';
			ctx.font = '600 13px "Instrument Sans"';

			ctx.fillText(title, boxX + 12, boxY + 17);

			lines.forEach((text, index) => {
				const y = boxY + 40 + index * 24;

				ctx.beginPath();
				ctx.arc(boxX + 15, y, 4, 0, Math.PI * 2);

				ctx.fillStyle = values[index]?.color || '#AAB4A5';
				ctx.fill();

				ctx.fillStyle = '#FFFFFF';
				ctx.font = '13px "Instrument Sans"';

				ctx.fillText(text, boxX + 26, y, width - 38);
			});

			ctx.restore();
		}
	};

	// Diagrammkonfiguration

	function createChartConfig(
		rows,
		metrics,
		type,
		limits,
		primary,
		from,
		to,
		interval,
		mode
	) {
		const units = [
			...new Set(metrics.map(sensor => sensor.unit))
		];

		const selected = metrics.find(
			sensor => sensor.key === primary
		);

		const range = limits ? selected?.range : null;

		const rangeAxis = selected
			? `y${units.indexOf(selected.unit)}`
			: null;

		const maximumGap = interval === 0
			? 90000
			: interval * 60000 * 1.5;

		const datasets = metrics.map(sensor => ({
			label: sensor.label,

			data: rows.map(row => ({
				x: Math.max(
					new Date(from).getTime(),
					new Date(row.measured_at).getTime()
				),

				y: valid(row[sensor.key])
					? Number(row[sensor.key])
					: null
			})),

			yAxisID: `y${units.indexOf(sensor.unit)}`,

			borderColor: sensor.color,

			backgroundColor: type === 'line'
				? `${sensor.color}12`
				: `${sensor.color}CC`,

			borderWidth: type === 'line' ? 2 : 0,

			fill:
				type === 'line' &&
				metrics.length === 1 &&
				!selected?.range,

			tension: 0,

			pointRadius: rows.length < 10 ? 3 : 0,
			pointHoverRadius: 0,

			borderRadius: 2,
			maxBarThickness: 24,

			spanGaps: maximumGap,
			maximumGap,

			unit: sensor.unit
		}));

		const scales = {
			x: {
				type: 'linear',

				...(mode === 'overview'
					? {
						min: new Date(from).getTime(),
						max: new Date(to).getTime()
					}
					: {}),

				grid: {
					display: false
				},

				ticks: {
					color: '#606B61',
					maxTicksLimit: 10,
					maxRotation: 0,
					padding: 10,

					font: {
						size: 12,
						family: 'Instrument Sans'
					},

					callback(value) {
						const duration = new Date(to) - new Date(from);

						if (mode === 'day' || duration <= 86400000) {
							return formatTime(value);
						}

						return new Date(value).toLocaleDateString(
							locale(),
							{
								day: '2-digit',
								month: '2-digit'
							}
						);
					}
				}
			}
		};

		units.forEach((unit, index) => {
			const axis = `y${index}`;

			const matchingSensors = metrics.filter(
				sensor => sensor.unit === unit
			);

			scales[axis] = {
				type: 'linear',
				axis: 'y',

				position: index === 0 ? 'left' : 'right',

				beginAtZero: type === 'bar',
				grace: '5%',

				grid: {
					color: '#E1E6DC',
					drawOnChartArea: index === 0
				},

				ticks: {
					color: matchingSensors.length === 1
						? matchingSensors[0].color
						: '#606B61',

					maxTicksLimit: 6,
					padding: 8,

					font: {
						size: 12,
						family: 'Instrument Sans'
					},

					callback(value) {
						return formatValue(value, unit);
					}
				}
			};
		});

		return {
			type,

			data: { datasets },

			plugins: [
				optimalRangePlugin,
				gapPlugin,
				crosshairPlugin
			],

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				parsing: false,

				interaction: {
					mode: 'index',
					axis: 'x',
					intersect: false
				},

				plugins: {
					legend: {
						display: false
					},

					optimalRange: {
						range,
						axis: rangeAxis
					},

					measurementGaps: {
						enabled: mode === 'day'
					},

					tooltip: {
						enabled: type === 'bar',

						backgroundColor: '#263D2D',
						padding: 12,
						cornerRadius: 5,
						bodySpacing: 6,

						titleFont: {
							size: 13
						},

						bodyFont: {
							size: 13
						},

						callbacks: {
							title(items) {
								return formatDateTime(items[0].parsed.x);
							},

							label(context) {
								return `${context.dataset.label}: ${
									formatValue(
										context.parsed.y,
										context.dataset.unit
									)
								}`;
							}
						}
					}
				},

				scales
			}
		};
	}
</script>

<!-- Icons -->

{#snippet sensorIcon(icon, size = 'h-5 w-5')}
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={size}
		aria-hidden="true"
	>
		{#if icon === 'temperature'}
			<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z" />
			<path d="M12 9v8" />

		{:else if icon === 'humidity'}
			<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z" />

		{:else if icon === 'soil'}
			<path d="m12 3 9 5-9 5-9-5 9-5Z" />
			<path d="m3 12 9 5 9-5M3 16l9 5 9-5" />

		{:else if icon === 'light'}
			<circle cx="12" cy="12" r="4" />
			<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />

		{:else if icon === 'calendar'}
			<rect x="3" y="5" width="18" height="16" rx="2" />
			<path d="M8 3v4M16 3v4M3 10h18" />

		{:else if icon === 'line'}
			<path d="m3 17 6-7 5 4 7-9" />

		{:else if icon === 'bar'}
			<path d="M5 19V12M10 19V5M15 19V9M20 19V3" />

		{:else if icon === 'download'}
			<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />

		{:else if icon === 'table'}
			<rect x="3" y="3" width="18" height="18" rx="2" />
			<path d="M3 10h18M11 3v18" />

		{:else if icon === 'info'}
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v5M12 8h.01" />

		{:else if icon === 'left'}
			<path d="m15 6-6 6 6 6" />

		{:else if icon === 'right'}
			<path d="m9 6 6 6-6 6" />

		{:else if icon === 'down'}
			<path d="m6 9 6 6 6-6" />

		{:else if icon === 'clock'}
			<circle cx="12" cy="12" r="9" />
			<path d="M12 6v6l4 2" />

		{:else if icon === 'check'}
			<path d="m5 12 4 4 10-10" />

		{:else}
			<path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z" />
			<path d="M4 21 15 10" />
		{/if}
	</svg>
{/snippet}

<!-- Wiederverwendbarer Schalter -->

{#snippet toggle(checked)}
	<span
		class={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
			checked ? 'bg-primary' : 'bg-[#CBD1C7]'
		}`}
	>
		<span
			class={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
				checked ? 'translate-x-4' : ''
			}`}
		></span>
	</span>
{/snippet}

<svelte:head>
	<title>{m.header_history()} · BioBox</title>
</svelte:head>

<svelte:window onkeydown={closeCalendar} />

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="verlauf" />

	<main class="mx-auto max-w-[1600px] pb-6 pt-3">

		{#if data.error || filterError}

			<div class="mb-4 rounded-md border border-danger/20 bg-danger-light px-4 py-3 text-[13px] text-danger">

				{filterError || (
					data.error === 'range_too_large'
						? translate(
							'Maximal 31 Tage auswählen.',
							'Select a maximum of 31 days.',
							'Zgjidh maksimumi 31 ditë.'
						)
						: data.error === 'invalid_range'
							? translate(
								'Ungültiger Zeitraum.',
								'Invalid time range.',
								'Periudhë e pavlefshme.'
							)
							: translate(
								'Messwerte konnten nicht geladen werden.',
								'Measurements could not be loaded.',
								'Matjet nuk mund të ngarkoheshin.'
							)
				)}

			</div>

		{/if}

		<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-[255px_minmax(0,1fr)]">

			<!-- Filterpanel -->

			<aside class="rounded-lg border border-border bg-surface p-4">

				<div class="mb-4 flex items-center gap-2.5">

					<span class="text-primary">
						{@render sensorIcon('soil', 'h-6 w-6')}
					</span>

					<h2 class="text-lg font-semibold">
						{translate('Sensoren', 'Sensors', 'Sensorët')}
					</h2>

				</div>

				<!-- Sensoren -->

				<div class="space-y-1.5">

					{#each sensors as sensor}

						<button
							type="button"
							onclick={() => selectSensor(sensor.key)}
							aria-pressed={selectedSensors.includes(sensor.key)}
							class={`flex w-full items-center gap-3 rounded-md px-2.5 py-3 text-left transition-colors ${
								selectedSensors.includes(sensor.key)
									? 'bg-accent-light'
									: 'hover:bg-surface-muted'
							}`}
						>

							<span
								class={`flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded border ${
									selectedSensors.includes(sensor.key)
										? 'border-primary bg-primary text-white'
										: 'border-[#AAB4A5] bg-surface'
								}`}
							>

								{#if selectedSensors.includes(sensor.key)}

									{@render sensorIcon('check', 'h-3.5 w-3.5')}

								{/if}

							</span>

							<span style={`color: ${sensor.color}`}>

								{@render sensorIcon(sensor.icon, 'h-5 w-5')}

							</span>

							<span class="text-[13px] font-medium">
								{sensor.label}
							</span>

						</button>

					{/each}

				</div>

				<!-- Mehrere Sensoren -->

				<div class="mt-4 border-t border-border pt-4">

					<button
						type="button"
						role="switch"
						aria-checked={multipleSensors}
						onclick={toggleMultipleSensors}
						class="flex w-full items-center gap-3 text-left"
					>

						{@render toggle(multipleSensors)}

						<span class="text-[12px] font-medium">

							{translate(
								'Mehrere Sensoren anzeigen',
								'Show multiple sensors',
								'Shfaq disa sensorë'
							)}

						</span>

					</button>

				</div>

				<!-- Zeitraum -->

				{#if viewMode === 'overview'}

					<div class="mt-4 border-t border-border pt-4">

						<div class="mb-3 flex items-center gap-2 text-primary">

							{@render sensorIcon('calendar')}

							<h3 class="text-[13px] font-semibold text-primary-text">
								{translate('Zeitraum', 'Time range', 'Periudha')}
							</h3>

						</div>

						<div class="space-y-2">

							{#each periods as option}

								<button
									type="button"
									onclick={() => selectPeriod(option)}
									disabled={loading}
									aria-pressed={period === option.key}
									class={`flex w-full items-center gap-2 rounded-md border px-3 py-2.5 text-left text-[13px] font-medium transition-colors disabled:opacity-60 ${
										period === option.key
											? 'border-primary bg-primary text-white'
											: 'border-border hover:bg-accent-light'
									}`}
								>

									{#if option.key === 'custom'}
										{@render sensorIcon('calendar', 'h-4 w-4')}
									{/if}

									{option.label}

								</button>

							{/each}

						</div>

						{#if period === 'custom'}

							<div class="mt-3 space-y-3">

								<label class="block">

									<span class="mb-1 block text-xs text-secondary-text">
										{translate('Von', 'From', 'Nga')}
									</span>

									<input
										type="datetime-local"
										bind:value={customFrom}
										class="w-full rounded-md border border-border bg-surface px-2 py-2.5 text-xs"
									/>

								</label>

								<label class="block">

									<span class="mb-1 block text-xs text-secondary-text">
										{translate('Bis', 'To', 'Deri')}
									</span>

									<input
										type="datetime-local"
										bind:value={customTo}
										min={customFrom}
										class="w-full rounded-md border border-border bg-surface px-2 py-2.5 text-xs"
									/>

								</label>

							</div>

						{/if}

					</div>

				{/if}

				<!-- Zeitauflösung -->

				<div class="mt-4 border-t border-border pt-4">

					<div class="mb-3 flex items-center justify-between gap-2">

						<div class="flex items-center gap-2 text-primary">

							{@render sensorIcon('clock')}

							<h3 class="text-[13px] font-semibold text-primary-text">

								{translate(
									'Zeitauflösung',
									'Time resolution',
									'Rezolucioni kohor'
								)}

							</h3>

						</div>

						<span
							class="cursor-help text-secondary-text"
							title={translate(
								'Bestimmt, wie detailliert die Messwerte angezeigt werden.',
								'Determines how detailed the measurements are displayed.',
								'Përcakton nivelin e detajeve të matjeve.'
							)}
						>
							{@render sensorIcon('info', 'h-4 w-4')}
						</span>

					</div>

					<div class="relative">

						<select
							value={aggregation}
							onchange={changeAggregation}
							disabled={loading}
							class="w-full cursor-pointer appearance-none rounded-md border border-border bg-surface bg-none px-3 py-3 pr-8 text-[13px]"
							aria-label={translate(
								'Zeitauflösung',
								'Time resolution',
								'Rezolucioni kohor'
							)}
						>

							{#each aggregationOptions as option}

								<option value={option.value}>
									{option.label}
								</option>

							{/each}

						</select>

						<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-primary">
							{@render sensorIcon('down', 'h-4 w-4')}
						</span>

					</div>

					<p class="mt-2 text-[11px] leading-relaxed text-secondary-text">

						{aggregation === 0
							? translate(
								'Alle Messwerte werden einzeln angezeigt.',
								'All measurements are displayed individually.',
								'Të gjitha matjet shfaqen individualisht.'
							)
							: translate(
								'Mehrere Messwerte werden zusammengefasst.',
								'Multiple measurements are grouped together.',
								'Disa matje grupohen së bashku.'
							)}

					</p>

					{#if aggregation !== 0 && selectedSensors.includes('dli_est_mol')}

						<p class="mt-1 text-[11px] leading-relaxed text-secondary-text">

							{translate(
								'DLI: letzter kumulierter Wert pro Intervall.',
								'DLI: last cumulative value per interval.',
								'DLI: vlera e fundit kumulative për interval.'
							)}

						</p>

					{/if}

				</div>

				<!-- Optimalbereich -->

<div class="mt-4 border-t border-border pt-4">

	<button
		type="button"
		role="switch"
		aria-checked={showLimits && !!activeSensor.range}
		onclick={() => {
			if (activeSensor.range) {
				showLimits = !showLimits;
			}
		}}
		class={`flex w-full items-center gap-3 text-left ${
			!activeSensor.range ? 'cursor-not-allowed opacity-50' : ''
		}`}
		title={!activeSensor.range
			? translate(
				'Für diesen Sensor ist kein Optimalbereich definiert.',
				'No optimal range is defined for this sensor.',
				'Për këtë sensor nuk është përcaktuar një interval optimal.'
			)
			: ''}
	>

		{@render toggle(showLimits && !!activeSensor.range)}

		<span class="text-[12px] font-medium">

			{translate(
				'Optimalbereich anzeigen',
				'Show optimal range',
				'Shfaq intervalin optimal'
			)}

		</span>

	</button>

	{#if !activeSensor.range}

		<p class="mt-2 text-[11px] leading-relaxed text-secondary-text">

			{translate(
				'Für diesen Sensor ist kein Optimalbereich definiert.',
				'No optimal range is defined for this sensor.',
				'Për këtë sensor nuk është përcaktuar një interval optimal.'
			)}

		</p>

	{/if}

</div>

				{#if viewMode === 'overview' && period === 'custom'}

					<button
						type="button"
						onclick={applyFilters}
						disabled={loading}
						class="mt-5 w-full rounded-md bg-primary px-3 py-3 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
					>

						{loading
							? translate('Laden...', 'Loading...', 'Duke ngarkuar...')
							: translate('Anwenden', 'Apply', 'Zbato')}

					</button>

				{/if}

				<button
					type="button"
					onclick={resetFilters}
					disabled={loading}
					class="mt-4 w-full rounded-md px-3 py-2.5 text-[13px] font-medium text-primary hover:bg-accent-light"
				>
					{translate(
						'Filter zurücksetzen',
						'Reset filters',
						'Rivendos filtrat'
					)}
				</button>

			</aside>

			<!-- Hauptbereich -->

			<div class="min-w-0 space-y-4">

				<!-- Diagramm -->

				<section class="min-w-0 rounded-lg border border-border bg-surface p-5">

					<div class="flex flex-wrap items-center justify-between gap-4">

						<div class="flex items-center gap-3">

							<div
								class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg"
								style={`color: ${activeSensor.color}; background-color: ${activeSensor.color}18`}
							>

								{@render sensorIcon(activeSensor.icon, 'h-7 w-7')}

							</div>

							<div>

								<h2 class="text-xl font-semibold tracking-tight">

									{activeSensors.length === 1
										? activeSensor.label
										: translate(
											'Umweltverlauf',
											'Environmental trends',
											'Ecuria mjedisore'
										)}

								</h2>

								<p class="mt-1 text-xs text-secondary-text">

									{#if viewMode === 'day'}

										{formatDate(data.from)}

									{:else}

										{formatDate(data.from)} – {formatDate(data.to)}

									{/if}

									· {aggregationLabel}

								</p>

							</div>

						</div>

						<!-- Diagrammtyp und Export -->

						<div class="flex flex-wrap items-center gap-3">

							<!-- Ansichtswechsel -->

							<div class="flex rounded-md border border-border bg-surface p-1">

								<button
									type="button"
									onclick={showOverview}
									disabled={loading}
									aria-pressed={viewMode === 'overview'}
									class={`flex items-center gap-2 rounded px-4 py-2.5 text-[13px] font-medium transition-colors ${
										viewMode === 'overview'
											? 'bg-primary text-white'
											: 'text-secondary-text hover:bg-surface-muted'
									}`}
								>
									{@render sensorIcon('line', 'h-4 w-4')}

									{translate(
										'Gesamtverlauf',
										'Overview',
										'Pasqyra e përgjithshme'
									)}
								</button>

								<!-- Kalender -->

								<div
									class="relative"
									role="presentation"
									onmouseenter={openCalendar}
									onmouseleave={() => calendarOpen = false}
								>

									<button
										type="button"
										onclick={openCalendar}
										disabled={loading}
										aria-expanded={calendarOpen}
										class={`flex items-center gap-2 rounded px-4 py-2.5 text-[13px] font-medium transition-colors ${
											viewMode === 'day'
												? 'bg-primary text-white'
												: 'text-secondary-text hover:bg-surface-muted'
										}`}
									>

										{@render sensorIcon('calendar', 'h-4 w-4')}

										{translate(
											'Tagesansicht',
											'Daily view',
											'Pamja ditore'
										)}

										{@render sensorIcon(
											'down',
											`h-3.5 w-3.5 transition-transform ${
												calendarOpen ? 'rotate-180' : ''
											}`
										)}

									</button>

									{#if calendarOpen}

										<div class="absolute right-0 top-full z-40 w-[300px] pt-2">

											<div class="rounded-lg border border-border bg-surface p-4 shadow-lg">

												<div class="mb-4 flex items-center justify-between">

													<button
														type="button"
														onclick={() => moveMonth(-1)}
														aria-label={translate(
															'Vorheriger Monat',
															'Previous month',
															'Muaji i mëparshëm'
														)}
														class="flex h-8 w-8 items-center justify-center rounded-md text-primary hover:bg-accent-light"
													>
														{@render sensorIcon('left', 'h-4 w-4')}
													</button>

													<span class="text-sm font-semibold capitalize">

														{calendarMonth.toLocaleDateString(
															locale(),
															{
																month: 'long',
																year: 'numeric'
															}
														)}

													</span>

													<button
														type="button"
														onclick={() => moveMonth(1)}
														aria-label={translate(
															'Nächster Monat',
															'Next month',
															'Muaji tjetër'
														)}
														class="flex h-8 w-8 items-center justify-center rounded-md text-primary hover:bg-accent-light"
													>
														{@render sensorIcon('right', 'h-4 w-4')}
													</button>

												</div>

												<div class="mb-2 grid grid-cols-7 text-center">

													{#each weekdays as weekday}
														<span class="py-1 text-xs font-medium text-secondary-text">
															{weekday}
														</span>
													{/each}

												</div>

												<div class="grid grid-cols-7 gap-1">

													{#each calendarDays as day}

														{#if day}

															<button
																type="button"
																onclick={() => selectDay(day.date)}
																disabled={day.date > today || loading}
																aria-label={formatDate(`${day.date}T12:00:00`)}
																aria-pressed={viewMode === 'day' && selectedDay === day.date}
																class={`flex h-9 items-center justify-center rounded-md text-[13px] tabular-nums transition-colors ${
																	viewMode === 'day' && selectedDay === day.date
																		? 'bg-primary font-semibold text-white'
																		: day.date === today
																			? 'border border-primary font-semibold text-primary hover:bg-accent-light'
																			: 'hover:bg-accent-light'
																} disabled:cursor-not-allowed disabled:opacity-25`}
															>

																{day.number}

															</button>

														{:else}

															<span></span>

														{/if}

													{/each}

												</div>

												<div class="mt-3 border-t border-border pt-3 text-center">

													<button
														type="button"
														onclick={() => selectDay(today)}
														class="text-[13px] font-medium text-primary hover:underline"
													>
														{translate('Heute', 'Today', 'Sot')}
													</button>

												</div>

											</div>

										</div>

									{/if}

								</div>

							</div>


							<div class="flex rounded-md border border-border p-0.5">

								<button
									type="button"
									onclick={() => chartType = 'line'}
									aria-pressed={chartType === 'line'}
									class={`flex items-center gap-2 rounded px-3 py-2.5 text-xs font-medium ${
										chartType === 'line'
											? 'bg-accent-light text-primary'
											: 'text-secondary-text hover:bg-surface-muted'
									}`}
								>

									{@render sensorIcon('line', 'h-4 w-4')}

									{translate('Linie', 'Line', 'Vijë')}

								</button>

								<button
									type="button"
									onclick={() => chartType = 'bar'}
									aria-pressed={chartType === 'bar'}
									class={`flex items-center gap-2 rounded px-3 py-2.5 text-xs font-medium ${
										chartType === 'bar'
											? 'bg-accent-light text-primary'
											: 'text-secondary-text hover:bg-surface-muted'
									}`}
								>

									{@render sensorIcon('bar', 'h-4 w-4')}

									{translate('Balken', 'Bars', 'Shtylla')}

								</button>

							</div>

							<button
								type="button"
								onclick={exportCSV}
								disabled={!history.length || loading}
								class="flex items-center gap-2 rounded-md border border-border px-3 py-3 text-xs font-medium text-primary hover:bg-accent-light disabled:opacity-40"
							>

								{@render sensorIcon('download', 'h-4 w-4')}

								{translate('CSV exportieren', 'Export CSV', 'Eksporto CSV')}

							</button>

						</div>

					</div>

					<!-- Tagesnavigation -->

					{#if viewMode === 'day'}

						<div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">

							<div class="flex items-center gap-3">

								<button
									type="button"
									onclick={() => moveDay(-1)}
									disabled={loading}
									aria-label={translate(
										'Vorheriger Tag',
										'Previous day',
										'Dita e mëparshme'
									)}
									class="flex h-9 w-9 items-center justify-center rounded-md border border-border text-primary hover:bg-accent-light disabled:opacity-40"
								>

									{@render sensorIcon('left', 'h-4 w-4')}

								</button>

								<span class="min-w-[115px] text-center text-sm font-semibold tabular-nums">
									{formatDate(`${selectedDay}T12:00:00`)}
								</span>

								<button
									type="button"
									onclick={() => moveDay(1)}
									disabled={loading || selectedDay >= today}
									aria-label={translate(
										'Nächster Tag',
										'Next day',
										'Dita tjetër'
									)}
									class="flex h-9 w-9 items-center justify-center rounded-md border border-border text-primary hover:bg-accent-light disabled:opacity-40"
								>

									{@render sensorIcon('right', 'h-4 w-4')}

								</button>

							</div>

							<span class="text-xs text-secondary-text">

								{#if data.firstMeasurement && data.lastMeasurement}

									{formatTime(data.firstMeasurement)}
									–
									{formatTime(data.lastMeasurement)}

									<span class="mx-1">·</span>

								{/if}

								{formatValue(data.totalMeasurements, '', 0)}

								{translate('Messungen', 'Measurements', 'Matje')}

							</span>

						</div>

					{/if}

					<!-- Datenverfügbarkeit -->

					{#if viewMode === 'overview' && history.length && dataCoverage < 20}

						<div class="mt-4 flex items-start gap-2 rounded-md border border-border bg-surface-muted/60 px-3 py-3">

							<span class="shrink-0 text-secondary-text">

								{@render sensorIcon('info', 'h-5 w-5')}

							</span>

							<div class="text-xs text-secondary-text">

								<p>

									{translate(
										'Messwerte sind nur für einen kleinen Teil des ausgewählten Zeitraums vorhanden.',
										'Measurements are only available for a small part of the selected period.',
										'Matjet janë të disponueshme vetëm për një pjesë të vogël të periudhës së zgjedhur.'
									)}

								</p>

								<p class="mt-1 font-medium">

									{formatDateTime(data.firstMeasurement)}
									–
									{formatDateTime(data.lastMeasurement)}

								</p>

							</div>

						</div>

					{/if}

					<!-- Chart -->

					{#if history.some(row => activeSensors.some(sensor => valid(row[sensor.key])))}

						<div class="relative mt-5 h-[300px] w-full xl:h-[350px]">

							<canvas
								use:chartAction={createChartConfig(
									history,
									activeSensors,
									chartType,
									showLimits,
									primarySensor,
									data.from,
									data.to,
									data.aggregation,
									viewMode
								)}
								role="img"
								aria-label={translate(
									'Messwertverlauf',
									'Measurement trends',
									'Ecuria e matjeve'
								)}
							></canvas>

						</div>

					{:else}

						<div class="flex h-[300px] flex-col items-center justify-center gap-3">

							<span class="text-secondary-text">

								{@render sensorIcon('line', 'h-10 w-10')}

							</span>

							<p class="text-[15px] font-medium">

								{translate(
									'Keine Messwerte verfügbar',
									'No measurements available',
									'Nuk ka matje të disponueshme'
								)}

							</p>

							<p class="text-[13px] text-secondary-text">

								{viewMode === 'day'
									? translate(
										'Für diesen Tag sind keine Messwerte vorhanden.',
										'No measurements are available for this day.',
										'Nuk ka matje për këtë ditë.'
									)
									: translate(
										'Bitte einen anderen Zeitraum auswählen.',
										'Please select another time range.',
										'Zgjidh një periudhë tjetër.'
									)}

							</p>

						</div>

					{/if}

					<!-- Legende -->

					<div class="my-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">

						{#each activeSensors as sensor}

							<button
								type="button"
								onclick={() => primarySensor = sensor.key}
								aria-pressed={primarySensor === sensor.key}
								class="flex items-center gap-2 text-xs hover:underline"
							>

								<span
									class="h-0.5 w-7"
									style={`background-color: ${sensor.color}`}
								></span>

								<span class={primarySensor === sensor.key
									? 'font-semibold'
									: 'text-secondary-text'}>

									{sensor.label}

								</span>

							</button>

						{/each}

						{#if showLimits && activeSensor.range}

							<div class="flex items-center gap-2 text-xs text-secondary-text">

								<span class="h-4 w-7 rounded border border-dashed border-primary bg-accent-light"></span>

								<span>

									{translate(
										'Vorläufiger Zielbereich',
										'Provisional target range',
										'Intervali paraprak'
									)}:

									{activeSensor.range[0]}–{activeSensor.range[1]}
									{activeSensor.unit}

								</span>

							</div>

						{/if}

						{#if viewMode === 'day' && chartType === 'line' && history.length}

							<div class="flex items-center gap-2 text-xs text-secondary-text">

								<span class="w-7 border-t border-dashed border-secondary-text"></span>

								{translate(
									'Messlücke',
									'Measurement gap',
									'Mungesë matjesh'
								)}

							</div>

						{/if}

					</div>

					<!-- Statistik -->

					<div
						class={`grid grid-cols-1 gap-3 border-t border-border pt-4 ${
							activeSensors.length > 1 ? 'xl:grid-cols-2' : ''
						}`}
					>

						{#each activeSensors as sensor}

							{@const stats = data.statistics[sensor.key] || {}}

							<section class="min-w-0 rounded-lg border border-border p-4">

								<div class="flex items-center gap-4">

									<div
										class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg"
										style={`color: ${sensor.color}; background-color: ${sensor.color}18`}
									>

										{@render sensorIcon(sensor.icon, 'h-7 w-7')}

									</div>

									<div class="min-w-0 flex-1">

										<h3 class="text-[14px] font-semibold">

											{sensor.label}

										</h3>

										<div class="mt-3 grid grid-cols-3 divide-x divide-border">

											<div>

												<p class="text-xs text-secondary-text">
													{m.dashboard_minimum()}
												</p>

												<p class="mt-1 text-[18px] font-semibold tabular-nums">

													{formatValue(stats.min, sensor.unit)}

												</p>

											</div>

											<div class="pl-4">

												<p class="text-xs text-secondary-text">
													{m.dashboard_maximum()}
												</p>

												<p class="mt-1 text-[18px] font-semibold tabular-nums">

													{formatValue(stats.max, sensor.unit)}

												</p>

											</div>

											<div class="pl-4">

												<p class="text-xs text-secondary-text">
													{m.dashboard_average()}
												</p>

												<p class="mt-1 text-[18px] font-semibold tabular-nums">

													{formatValue(stats.avg, sensor.unit)}

												</p>

											</div>

										</div>

									</div>

								</div>

							</section>

						{/each}

					</div>

				</section>

				<!-- Messwerttabelle -->

				<section class="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">

					<div class="flex flex-wrap items-center justify-between gap-3 p-5">

						<div class="flex items-center gap-3">

							<span class="text-primary">

								{@render sensorIcon('table', 'h-6 w-6')}

							</span>

							<div>

								<h2 class="text-[17px] font-semibold">

									{translate('Messwerte', 'Measurements', 'Matjet')}

								</h2>

								<p class="mt-1 text-xs text-secondary-text">

									{formatValue(data.totalMeasurements, '', 0)}

									{translate(
										'Originalmessungen',
										'Original measurements',
										'Matje origjinale'
									)}

								</p>

							</div>

						</div>

						<!-- Seitenwechsel -->

						<div class="flex items-center gap-3 text-xs">

							<span class="text-secondary-text">

								{formatValue(history.length, '', 0)}

								{translate('Einträge', 'Entries', 'Regjistrime')}

							</span>

							<button
								type="button"
								onclick={() => currentPage--}
								disabled={currentPage <= 1}
								aria-label={translate(
									'Vorherige Seite',
									'Previous page',
									'Faqja e mëparshme'
								)}
								class="flex h-8 w-8 items-center justify-center rounded-md border border-border text-primary hover:bg-accent-light disabled:opacity-30"
							>

								{@render sensorIcon('left', 'h-4 w-4')}

							</button>

							<span class="font-medium tabular-nums">

								{currentPage} / {totalPages}

							</span>

							<button
								type="button"
								onclick={() => currentPage++}
								disabled={currentPage >= totalPages}
								aria-label={translate(
									'Nächste Seite',
									'Next page',
									'Faqja tjetër'
								)}
								class="flex h-8 w-8 items-center justify-center rounded-md border border-border text-primary hover:bg-accent-light disabled:opacity-30"
							>

								{@render sensorIcon('right', 'h-4 w-4')}

							</button>

						</div>

					</div>

					<div class="overflow-x-auto px-4 pb-4">

						<table class="w-full whitespace-nowrap text-left text-xs">

							<thead class="bg-surface-muted">

								<tr>

									<th
										scope="col"
										aria-sort={descending ? 'descending' : 'ascending'}
										class="rounded-l-md px-3 py-3 font-semibold"
									>

										<button
											type="button"
											onclick={() => {
												descending = !descending;
												currentPage = 1;
											}}
											class="text-primary"
										>

											{translate('Zeit', 'Time', 'Koha')}

											{descending ? '↓' : '↑'}

										</button>

									</th>

									{#each sensors as sensor}

										<th
											scope="col"
											class="px-3 py-3 text-right font-medium last:rounded-r-md"
										>

											{sensor.short}

											<span class="text-secondary-text">

												({sensor.unit})

											</span>

										</th>

									{/each}

								</tr>

							</thead>

							<tbody class="divide-y divide-divider">

								{#each visibleRows as row}

									<tr class="hover:bg-surface-muted/50">

										<td class="px-3 py-3 font-medium tabular-nums">

											{viewMode === 'day'
												? formatTime(row.measured_at, true)
												: formatDateTime(row.measured_at)}

										</td>

										{#each sensors as sensor}

											<td class="px-3 py-3 text-right tabular-nums">

												{formatValue(
													row[sensor.key],
													'',
													sensor.key === 'light_lux' ? 0 : 1
												)}

											</td>

										{/each}

									</tr>

								{:else}

									<tr>

										<td colspan="7" class="py-10 text-center text-secondary-text">

											{translate(
												'Keine Messwerte verfügbar.',
												'No measurements available.',
												'Nuk ka matje të disponueshme.'
											)}

										</td>

									</tr>

								{/each}

							</tbody>

						</table>

					</div>

					<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs text-secondary-text">

						<span>

							{data.aggregation === 0
								? translate(
									'Originalmesswerte',
									'Raw measurements',
									'Matjet origjinale'
								)
								: translate(
									'Zusammengefasste Messwerte',
									'Aggregated measurements',
									'Matjet e grupuara'
								) + ' · ' + aggregationLabel}

						</span>

						{#if history.length}

							<span>

								{(currentPage - 1) * pageSize + 1}
								–
								{Math.min(currentPage * pageSize, history.length)}
								/
								{history.length}

							</span>

						{/if}

					</div>

				</section>

			</div>

		</div>

	</main>

</div>