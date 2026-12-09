<script>
	import { onMount } from 'svelte';
	import Chart from 'chart.js/auto';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	let latest = $state(data.latest);
	let history = $state(data.history ?? []);
	let connectionError = $state(data.connectionError);
	let currentTime = $state(Date.now());
	let lastRefresh = $state(Date.now());

	let updating = $state(false);
	let autoRefresh = $state(true);
	let period = $state(60);
	let chartType = $state('line');

	let multipleSensors = $state(false);
	let showLimits = $state(false);

	let selectedSensors = $state(['air_temp_c']);
	let primarySensor = $state('air_temp_c');

	function translate(de, en, sq) {
		const locale = getLocale();

		if (locale === 'en') return en;
		if (locale === 'sq') return sq;

		return de;
	}

	function currentLocale() {
		return getLocale() === 'en' ? 'en-US' : 'de-DE';
	}

	// OPTIMALBEREICHE

	const optimalRanges = {
		air_temp_c: { min: 20, max: 28 },
		air_humidity_pct: { min: 50, max: 70 },
		soil_moisture_pct: null,
		soil_temp_c: { min: 18, max: 25 },
		light_lux: null,
		dli_est_mol: null
	};

	// SENSORDEFINITIONEN

	let sensors = $derived([
		{
			key: 'air_temp_c',
			label: m.dashboard_air_temperature(),
			short: translate('Lufttemp.', 'Air temp.', 'Temp. e ajrit'),
			unit: '°C',
			color: '#3F704D',
			background: '#DBE9DA',
			icon: 'temperature',
			healthKeys: ['bme280']
		},
		{
			key: 'air_humidity_pct',
			label: m.dashboard_humidity(),
			short: translate('Luftfeuchte', 'Humidity', 'Lagështia'),
			unit: '%',
			color: '#45858C',
			background: '#DCEBED',
			icon: 'humidity',
			healthKeys: ['bme280']
		},
		{
			key: 'soil_moisture_pct',
			label: m.dashboard_soil_moisture(),
			short: translate('Bodenfeuchte', 'Soil moisture', 'Lagështia e tokës'),
			unit: '%',
			color: '#75863E',
			background: '#E6EBD1',
			icon: 'soil',
			healthKeys: ['soil', 'soil_sensor']
		},
		{
			key: 'soil_temp_c',
			label: m.dashboard_soil_temperature(),
			short: translate('Bodentemp.', 'Soil temp.', 'Temp. e tokës'),
			unit: '°C',
			color: '#A56849',
			background: '#F0E2D8',
			icon: 'temperature',
			healthKeys: ['ds18b20']
		},
		{
			key: 'light_lux',
			label: m.dashboard_light_level(),
			short: translate('Lichtstärke', 'Light', 'Drita'),
			unit: 'lux',
			color: '#BD8B36',
			background: '#F4E8CE',
			icon: 'light',
			healthKeys: ['veml7700', 'light_sensor']
		},
		{
			key: 'dli_est_mol',
			label: 'DLI',
			short: 'DLI',
			unit: m.dashboard_dli_unit(),
			color: '#647F64',
			background: '#DFE9DE',
			icon: 'leaf',
			healthKeys: ['veml7700', 'light_sensor']
		}
	]);

	let activeSensor = $derived(
		sensors.find((sensor) => sensor.key === primarySensor)
		?? sensors[0]
	);

	let activeSensors = $derived(
		sensors.filter((sensor) =>
			selectedSensors.includes(sensor.key)
		)
	);

	let activeOptimalRange = $derived(
		optimalRanges[primarySensor] ?? null
	);

	let measurementAge = $derived(
		latest?.measured_at
			? currentTime - new Date(latest.measured_at).getTime()
			: Infinity
	);

	let isLive = $derived(
		!connectionError &&
		measurementAge >= 0 &&
		measurementAge <= 120000
	);

	let chartEnd = $derived(
		!isLive && latest?.measured_at
			? new Date(latest.measured_at).getTime()
			: currentTime
	);

	let visibleHistory = $derived(
		history
			.filter((row) => {
				const time = new Date(row.measured_at).getTime();

				return (
					time >= chartEnd - period * 60000 &&
					time <= chartEnd
				);
			})
			.sort(
				(a, b) =>
					new Date(a.measured_at).getTime() -
					new Date(b.measured_at).getTime()
			)
	);

	let recentMeasurements = $derived(
		[...visibleHistory].reverse().slice(0, 8)
	);

	// FORMATIERUNG

	function hasValue(value) {
		return value != null && Number.isFinite(Number(value));
	}

	function formatValue(value, unit = '', digits = 1) {
		if (!hasValue(value)) return '–';

		const number = Number(value).toLocaleString(
			currentLocale(),
			{
				maximumFractionDigits: digits
			}
		);

		return unit ? `${number} ${unit}` : number;
	}

	function formatSensorValue(value, sensor) {
		return formatValue(
			value,
			sensor.unit,
			sensor.key === 'light_lux' ? 0 : 1
		);
	}

	function formatTime(value, seconds = false) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		return date.toLocaleTimeString(currentLocale(), {
			hour: '2-digit',
			minute: '2-digit',
			...(seconds ? { second: '2-digit' } : {})
		});
	}

	function formatDateTime(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		const formattedDate = date.toLocaleDateString(
			currentLocale(),
			{
				day: '2-digit',
				month: '2-digit',
				year: 'numeric'
			}
		);

		return `${formattedDate} · ${formatTime(value, true)}`;
	}

	// STATISTIK

	let statistics = $derived.by(() => {
		const values = visibleHistory
			.map((row) => row[primarySensor])
			.filter(hasValue)
			.map(Number);

		return {
			current: latest?.[primarySensor] ?? null,

			minimum: values.length
				? Math.min(...values)
				: null,

			maximum: values.length
				? Math.max(...values)
				: null,

			average: values.length
				? values.reduce((sum, value) => sum + value, 0)
					/ values.length
				: null
		};
	});

	// SENSORAUSWAHL

	function selectSensor(key) {
		if (!multipleSensors) {
			selectedSensors = [key];
			primarySensor = key;
			return;
		}

		if (selectedSensors.includes(key)) {
			if (selectedSensors.length === 1) return;

			selectedSensors = selectedSensors.filter(
				(sensorKey) => sensorKey !== key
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

	function toggleAutoRefresh() {
		autoRefresh = !autoRefresh;

		if (autoRefresh) {
			updateData();
		}
	}

	// SENSORSTATUS

	function getSensorHealth() {
		let health = latest?.sensor_health;

		if (typeof health === 'string') {
			try {
				health = JSON.parse(health);
			} catch {
				return {};
			}
		}

		return health ?? {};
	}

	function getSensorStatus(sensor) {
		if (!isLive) return 'unknown';

		const health = getSensorHealth();

		for (const key of sensor.healthKeys) {
			if (health[key]) return health[key];
		}

		return 'unknown';
	}

	let sensorSystemStatus = $derived.by(() => {
		const states = sensors.map(getSensorStatus);

		if (states.includes('fault')) return 'fault';

		if (
			states.includes('stale') ||
			states.includes('warning') ||
			states.includes('uncalibrated')
		) {
			return 'warning';
		}

		if (states.every((state) => state === 'ok')) {
			return 'ok';
		}

		return 'unknown';
	});

	function statusInformation(status) {
		if (status === 'ok') {
			return {
				label: 'OK',
				color: '#4A773E'
			};
		}

		if (status === 'fault') {
			return {
				label: translate('Fehler', 'Error', 'Gabim'),
				color: '#AD5248'
			};
		}

		if (
			status === 'warning' ||
			status === 'stale' ||
			status === 'uncalibrated'
		) {
			return {
				label: translate('Warnung', 'Warning', 'Paralajmërim'),
				color: '#BD8B36'
			};
		}

		return {
			label: translate('Unbekannt', 'Unknown', 'E panjohur'),
			color: '#92988F'
		};
	}

	// DATEN AKTUALISIEREN

	async function updateData() {
		if (updating) return;

		updating = true;

		try {
			const response = await fetch(
				`/api/v1/telemetry?t=${Date.now()}`,
				{ cache: 'no-store' }
			);

			if (response.status === 404) {
				latest = null;
				history = [];
				connectionError = false;
				return;
			}

			if (!response.ok) {
				throw new Error('Telemetry request failed');
			}

			const measurement = await response.json();

			const now = Date.now();

			const timestamp = new Date(
				measurement.measured_at
			).getTime();

			if (!Number.isFinite(timestamp)) {
				throw new Error('Invalid measurement timestamp');
			}

			const end = now - timestamp > 120000
				? timestamp
				: now;

			const from = new Date(
				end - period * 60000
			).toISOString();

			const to = new Date(end).toISOString();

			const historyResponse = await fetch(
				`/api/v1/telemetry?from=${from}&to=${to}`,
				{ cache: 'no-store' }
			);

			if (!historyResponse.ok) {
				throw new Error('History request failed');
			}

			const rows = await historyResponse.json();

			if (!Array.isArray(rows)) {
				throw new Error('Invalid measurement history');
			}

			latest = measurement;

			history = rows.filter(
				(row) => row.device_id === measurement.device_id
			);

			connectionError = false;
			lastRefresh = Date.now();

		} catch (error) {
			connectionError = true;

			console.error(
				'Fehler beim Aktualisieren der Live-Daten:',
				error
			);
		} finally {
			currentTime = Date.now();
			updating = false;
		}
	}

	async function changePeriod(event) {
		period = Number(event.currentTarget.value);
		await updateData();
	}

	// CHART.JS

	function chartAction(canvas, config) {
		let chart = new Chart(canvas, config);

		return {
			update(newConfig) {
				if (chart.config.type !== newConfig.type) {
					chart.destroy();
					chart = new Chart(canvas, newConfig);
				} else {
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

	// OPTIMALBEREICH IM DIAGRAMM

	const optimalRangePlugin = {
		id: 'optimalRange',

		beforeDatasetsDraw(chart, args, options) {
			if (!options.enabled || !options.range) return;

			const { ctx, chartArea, scales } = chart;

			const axis = scales[options.axisId];

			if (!axis) return;

			const range = options.range;

			const firstY = axis.getPixelForValue(range.max);
			const secondY = axis.getPixelForValue(range.min);

			const top = Math.max(
				chartArea.top,
				Math.min(firstY, secondY)
			);

			const bottom = Math.min(
				chartArea.bottom,
				Math.max(firstY, secondY)
			);

			if (bottom <= top) return;

			ctx.save();

			// Dezenter grüner Hintergrund

			ctx.fillStyle = 'rgba(117, 150, 92, 0.13)';

			ctx.fillRect(
				chartArea.left,
				top,
				chartArea.right - chartArea.left,
				bottom - top
			);

			// Grenzen des Optimalbereichs

			ctx.strokeStyle = 'rgba(95, 129, 73, 0.65)';
			ctx.lineWidth = 1;
			ctx.setLineDash([5, 4]);

			[firstY, secondY].forEach((y) => {
				if (
					y >= chartArea.top &&
					y <= chartArea.bottom
				) {
					ctx.beginPath();

					ctx.moveTo(chartArea.left, y);
					ctx.lineTo(chartArea.right, y);

					ctx.stroke();
				}
			});

			ctx.restore();
		}
	};

	// HILFSLINIE UND KONTINUIERLICHER HOVER

	const crosshairPlugin = {
		id: 'liveCrosshair',

		afterEvent(chart, args) {
			if (chart.config.type !== 'line') return;

			const event = args.event;
			const area = chart.chartArea;

			if (!area) return;

			const inside =
				event.type !== 'mouseout' &&
				event.x >= area.left &&
				event.x <= area.right &&
				event.y >= area.top &&
				event.y <= area.bottom;

			chart.hoverX = inside ? event.x : null;

			args.changed = true;
		},

		afterDraw(chart) {
			if (chart.config.type !== 'line') return;
			if (chart.hoverX == null) return;

			const { ctx, chartArea, scales } = chart;

			const x = chart.hoverX;

			if (x < chartArea.left || x > chartArea.right) {
				return;
			}

			const time = scales.x.getValueForPixel(x);

			const measurements = [];

			chart.data.datasets.forEach((dataset, index) => {
				if (!chart.isDatasetVisible(index)) return;

				const values = dataset.data
					.filter((point) => Number.isFinite(point.x))
					.sort((a, b) => a.x - b.x);

				if (!values.length) return;

				let value = null;
				let estimated = false;

				// Exakter Messpunkt

				const exactPoint = values.find(
					(point) =>
						Math.abs(point.x - time) < 1 &&
						hasValue(point.y)
				);

				if (exactPoint) {
					value = exactPoint.y;
				}

				// Interpolation zwischen Messpunkten

				else {
					for (let i = 0; i < values.length - 1; i++) {
						const start = values[i];
						const end = values[i + 1];

						if (
							time >= start.x &&
							time <= end.x &&
							end.x > start.x &&
							hasValue(start.y) &&
							hasValue(end.y)
						) {
							const progress =
								(time - start.x) /
								(end.x - start.x);

							value =
								Number(start.y) +
								progress *
									(Number(end.y) - Number(start.y));

							estimated = progress > 0 && progress < 1;

							break;
						}
					}
				}

				if (value == null) return;

				const axis = scales[dataset.yAxisID];

				if (!axis) return;

				measurements.push({
					label: dataset.label,
					value,
					unit: dataset.sensorUnit,
					color: dataset.borderColor,
					y: axis.getPixelForValue(value),
					estimated
				});
			});

			if (!measurements.length) return;

			ctx.save();

			// Vertikale Hilfslinie

			ctx.beginPath();
			ctx.setLineDash([4, 4]);
			ctx.strokeStyle = '#879582';
			ctx.lineWidth = 1;

			ctx.moveTo(x, chartArea.top);
			ctx.lineTo(x, chartArea.bottom);

			ctx.stroke();
			ctx.setLineDash([]);

			// Markierte Messwerte

			measurements.forEach((measurement) => {
				if (
					measurement.y < chartArea.top ||
					measurement.y > chartArea.bottom
				) return;

				ctx.beginPath();

				ctx.arc(
					x,
					measurement.y,
					4,
					0,
					Math.PI * 2
				);

				ctx.fillStyle = measurement.color;
				ctx.fill();

				ctx.strokeStyle = '#FFFFFF';
				ctx.lineWidth = 1.5;
				ctx.stroke();
			});

			// Tooltip

			const timeText = formatDateTime(time);

			const labels = measurements.map((measurement) => {
				const value =
					(measurement.estimated ? '≈ ' : '') +
					formatValue(
						measurement.value,
						measurement.unit,
						measurement.unit === 'lux' ? 0 : 1
					);

				return `${measurement.label}: ${value}`;
			});

			ctx.font = '500 12px "Instrument Sans"';

			const boxWidth = Math.min(
				chart.width - 10,
				Math.max(
					180,
					ctx.measureText(timeText).width + 24,
					...labels.map(
						(label) => ctx.measureText(label).width + 40
					)
				)
			);

			const boxHeight = 35 + measurements.length * 23;

			let boxX = x + 14;

			if (boxX + boxWidth > chart.width - 5) {
				boxX = x - boxWidth - 14;
			}

			boxX = Math.max(
				5,
				Math.min(boxX, chart.width - boxWidth - 5)
			);

			const boxY = Math.max(
				5,
				Math.min(
					chartArea.top + 10,
					chart.height - boxHeight - 5
				)
			);

			ctx.fillStyle = '#263D2D';

			ctx.beginPath();

			ctx.roundRect(
				boxX,
				boxY,
				boxWidth,
				boxHeight,
				6
			);

			ctx.fill();

			ctx.textAlign = 'left';
			ctx.textBaseline = 'middle';

			ctx.fillStyle = '#FFFFFF';
			ctx.font = '600 12px "Instrument Sans"';

			ctx.fillText(
				timeText,
				boxX + 12,
				boxY + 17
			);

			// Trennlinie

			ctx.beginPath();

			ctx.strokeStyle = 'rgba(255,255,255,0.2)';
			ctx.lineWidth = 1;

			ctx.moveTo(boxX + 12, boxY + 30);
			ctx.lineTo(boxX + boxWidth - 12, boxY + 30);

			ctx.stroke();

			// Sensorwerte

			measurements.forEach((measurement, index) => {
				const rowY = boxY + 43 + index * 23;

				ctx.beginPath();

				ctx.arc(
					boxX + 16,
					rowY,
					4,
					0,
					Math.PI * 2
				);

				ctx.fillStyle = measurement.color;
				ctx.fill();

				ctx.fillStyle = '#FFFFFF';
				ctx.font = '500 12px "Instrument Sans"';

				ctx.fillText(
					labels[index],
					boxX + 28,
					rowY,
					boxWidth - 40
				);
			});

			ctx.restore();
		}
	};

	// DIAGRAMMKONFIGURATION

	function createChartConfig(
		rows,
		metrics,
		type,
		minutes,
		end,
		displayLimits,
		primary
	) {
		const units = [...new Set(
			metrics.map((sensor) => sensor.unit)
		)];

		const selectedMetric = metrics.find(
			(sensor) => sensor.key === primary
		);

		const optimalRange = displayLimits
			? optimalRanges[primary]
			: null;

		const optimalAxis = selectedMetric
			? `axis${units.indexOf(selectedMetric.unit)}`
			: null;

		const datasets = metrics.map((sensor) => {
			const axis = `axis${units.indexOf(sensor.unit)}`;

			return {
				label: sensor.label,

				data: rows.map((row) => ({
					x: new Date(row.measured_at).getTime(),
					y: hasValue(row[sensor.key])
						? Number(row[sensor.key])
						: null
				})),

				yAxisID: axis,

				borderColor: sensor.color,

				backgroundColor:
					type === 'line'
						? `${sensor.color}12`
						: `${sensor.color}CC`,

				borderWidth: type === 'line' ? 1.6 : 0,

				fill: type === 'line' && metrics.length === 1,

				tension: 0,

				pointRadius: rows.length === 1 ? 3 : 0,
				pointHoverRadius: 0,

				borderRadius: type === 'bar' ? 2 : 0,

				maxBarThickness: 20,

				spanGaps: false,

				sensorUnit: sensor.unit
			};
		});

		const scales = {
			x: {
				type: 'linear',

				min: end - minutes * 60000,
				max: end,

				grid: {
					display: false,
					drawTicks: false
				},

				border: {
					color: '#C5CCC1'
				},

				ticks: {
					maxTicksLimit: 12,
					maxRotation: 0,
					padding: 10,
					color: '#606B61',

					font: {
						size: 11,
						family: 'Instrument Sans'
					},

					callback(value) {
						return formatTime(value);
					}
				}
			}
		};

		units.forEach((unit, index) => {
			const unitSensors = metrics.filter(
				(sensor) => sensor.unit === unit
			);

			const axisColor = unitSensors.length === 1
				? unitSensors[0].color
				: '#606B61';

			const axisId = `axis${index}`;

			const range = optimalAxis === axisId
				? optimalRange
				: null;

			scales[axisId] = {
				type: 'linear',

				axis: 'y',

				position: index === 0 ? 'left' : 'right',

				grace: '8%',

				beginAtZero: type === 'bar',

				...(range
					? {
						suggestedMin: range.min,
						suggestedMax: range.max
					}
					: {}),

				grid: {
					drawOnChartArea: index === 0,
					drawTicks: false,
					color: '#E1E6DC'
				},

				border: {
					color: '#C5CCC1'
				},

				ticks: {
					color: axisColor,
					maxTicksLimit: 6,
					padding: 8,

					font: {
						family: 'Instrument Sans',
						size: 11
					},

					callback(value) {
						return formatValue(
							value,
							unit,
							unit === 'lux' ? 0 : 1
						);
					}
				}
			};
		});

		return {
			type,

			data: {
				datasets
			},

			plugins: [
				optimalRangePlugin,
				crosshairPlugin
			],

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				parsing: false,

				locale: currentLocale(),

				events: [
					'mousemove',
					'mouseout',
					'click',
					'touchstart',
					'touchmove'
				],

				interaction: {
					mode: 'index',
					intersect: false
				},

				layout: {
					padding: {
						top: 12,
						left: 4,
						right: 4,
						bottom: 0
					}
				},

				plugins: {
					legend: {
						display: false
					},

					optimalRange: {
						enabled: displayLimits,
						range: optimalRange,
						axisId: optimalAxis
					},

					tooltip: {
						enabled: type === 'bar',

						backgroundColor: '#263D2D',

						titleColor: '#FFFFFF',
						bodyColor: '#FFFFFF',

						padding: 12,
						cornerRadius: 6,

						boxPadding: 5,
						usePointStyle: true,

						titleMarginBottom: 9,
						bodySpacing: 7,

						titleFont: {
							family: 'Instrument Sans',
							size: 12,
							weight: '600'
						},

						bodyFont: {
							family: 'Instrument Sans',
							size: 12
						},

						callbacks: {
							title(items) {
								return items.length
									? formatDateTime(items[0].parsed.x)
									: '';
							},

							label(context) {
								return `${context.dataset.label}: ${
									formatValue(
										context.parsed.y,
										context.dataset.sensorUnit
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

	onMount(() => {
		Chart.defaults.font.family = 'Instrument Sans';

		currentTime = Date.now();

		const interval = setInterval(() => {
			currentTime = Date.now();

			if (autoRefresh) {
				updateData();
			}
		}, 5000);

		return () => clearInterval(interval);
	});
</script>

<!-- SENSOR ICONS -->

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

		{:else}

			<path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z" />
			<path d="M4 21 15 10" />

		{/if}

	</svg>

{/snippet}

<!-- STATUS ICON -->

{#snippet statusIndicator(status)}

	{@const information = statusInformation(status)}

	<div class="flex items-center gap-2">

		<span
			class="flex h-4 w-4 items-center justify-center rounded-full"
			style={`background-color: ${information.color}`}
		>

			{#if status === 'ok'}

				<svg
					viewBox="0 0 16 16"
					fill="none"
					stroke="white"
					stroke-width="1.6"
					stroke-linecap="round"
					stroke-linejoin="round"
					class="h-3 w-3"
					aria-hidden="true"
				>
					<path d="m4 8 3 3 5-6" />
				</svg>

			{:else}

				<span class="text-[10px] font-semibold text-white">
					{status === 'unknown' ? '–' : '!'}
				</span>

			{/if}

		</span>

		<span
			class="text-[12px] font-semibold"
			style={`color: ${information.color}`}
		>
			{information.label}
		</span>

	</div>

{/snippet}

<svelte:head>
	<title>{m.header_live_data()} · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="live-daten" />

	<main class="mx-auto max-w-[1600px] pb-6 pt-5">

		<!-- SEITENKOPF -->

		<div class="mb-5 flex flex-wrap items-center justify-between gap-4">

			<div>

				<h1 class="text-[28px] font-semibold leading-tight tracking-[-0.04em]">
					{m.header_live_data()}
				</h1>

				<p class="mt-1 text-xs text-secondary-text">

					{translate(
						'Echtzeitüberwachung der Sensoren und Umgebungsbedingungen.',
						'Real-time monitoring of sensors and environmental conditions.',
						'Monitorimi në kohë reale i sensorëve dhe kushteve mjedisore.'
					)}

				</p>

			</div>

			<!-- KOMPAKTE STATUSLEISTE -->

			<div class="flex flex-wrap items-center gap-3 text-[11px]">

				<div class="flex items-center gap-2">

					<span
						class={`h-2 w-2 shrink-0 rounded-full ${
							isLive
								? 'bg-success'
								: connectionError
									? 'bg-danger'
									: 'bg-inactive'
						}`}
					></span>

					<span class="font-medium text-secondary-text">

						{#if isLive}

							Live

						{:else if connectionError}

							{translate(
								'Verbindungsfehler',
								'Connection error',
								'Gabim në lidhje'
							)}

						{:else}

							{translate(
								'Keine Live-Daten',
								'No live data',
								'Pa të dhëna live'
							)}

						{/if}

					</span>

				</div>

				<div class="h-5 w-px bg-border"></div>

				<!-- LETZTE MESSUNG -->

				<div class="flex flex-wrap items-center gap-2">

					<span class="text-secondary-text">
						{m.dashboard_last_measurement()}:
					</span>

					<span class="font-medium tabular-nums">
						{formatDateTime(latest?.measured_at)}
					</span>

				</div>

				<div class="h-5 w-px bg-border"></div>

				<!-- AUTO UPDATE -->

				<div class="flex items-center gap-2">

					<span class="whitespace-nowrap text-[11px] font-medium text-secondary-text">

						{autoRefresh
							? translate('Auto · 5 s', 'Auto · 5 s', 'Auto · 5 s')
							: translate('Pausiert', 'Paused', 'Në pauzë')}

					</span>

					<div class="flex items-center overflow-hidden rounded-md border border-border bg-surface">

						<!-- MANUELLE AKTUALISIERUNG -->

						<button
							type="button"
							onclick={updateData}
							disabled={updating}
							class="flex h-8 w-9 items-center justify-center text-primary transition-colors hover:bg-accent-light disabled:opacity-50"
							aria-label={translate(
								'Aktualisieren',
								'Refresh',
								'Përditëso'
							)}
							title={translate(
								'Jetzt aktualisieren',
								'Refresh now',
								'Përditëso tani'
							)}
						>

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.6"
								stroke-linecap="round"
								stroke-linejoin="round"
								class={`h-4 w-4 ${updating ? 'animate-spin' : ''}`}
								aria-hidden="true"
							>

								<path d="M20 7v5h-5M4 17v-5h5" />
								<path d="M5 9a8 8 0 0 1 13-4l2 3M19 15a8 8 0 0 1-13 4l-2-3" />

							</svg>

						</button>

						<!-- PAUSE / PLAY -->

						<button
							type="button"
							onclick={toggleAutoRefresh}
							aria-pressed={autoRefresh}
							aria-label={autoRefresh
								? translate(
									'Automatische Aktualisierung pausieren',
									'Pause automatic refresh',
									'Ndalo përditësimin automatik'
								)
								: translate(
									'Automatische Aktualisierung fortsetzen',
									'Resume automatic refresh',
									'Vazhdo përditësimin automatik'
								)}
							title={autoRefresh
								? translate('Pausieren', 'Pause', 'Ndalo')
								: translate('Fortsetzen', 'Resume', 'Vazhdo')}
							class="flex h-8 w-9 items-center justify-center border-l border-border text-primary transition-colors hover:bg-accent-light"
						>

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.7"
								stroke-linecap="round"
								stroke-linejoin="round"
								class="h-4 w-4"
								aria-hidden="true"
							>

								{#if autoRefresh}

									<path d="M9 5v14M15 5v14" />

								{:else}

									<path d="m9 5 11 7-11 7Z" />

								{/if}

							</svg>

						</button>

					</div>

				</div>

			</div>

		</div>

		<!-- HINWEIS HISTORISCHE DATEN -->

		{#if !isLive && latest}

			<div class="mb-4 flex items-center gap-2 rounded-md border border-warning/20 bg-warning-light px-3 py-2">

				<span class="h-2 w-2 shrink-0 rounded-full bg-warning"></span>

				<p class="text-[11px] text-secondary-text">

					{translate(
						'Keine aktuellen Live-Daten. Angezeigt werden die zuletzt verfügbaren Messwerte.',
						'No current live data. The latest available readings are displayed.',
						'Nuk ka të dhëna aktuale live. Shfaqen matjet e fundit të disponueshme.'
					)}

				</p>

			</div>

		{/if}

		<!-- MONITORING WORKSPACE -->

		<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-[235px_minmax(0,1fr)]">

			<!-- LINKES SENSORPANEL -->

			<aside class="rounded-lg border border-border bg-surface p-4">

				<h2 class="mb-4 text-[17px] font-semibold tracking-tight">

					{translate('Sensoren', 'Sensors', 'Sensorët')}

				</h2>

				<div class="space-y-1">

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

							<!-- CHECKBOX -->

							<span
								class={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
									selectedSensors.includes(sensor.key)
										? 'border-primary bg-primary text-white'
										: 'border-[#AAB4A5] bg-surface'
								}`}
							>

								{#if selectedSensors.includes(sensor.key)}

									<svg
										viewBox="0 0 16 16"
										fill="none"
										stroke="currentColor"
										stroke-width="1.7"
										stroke-linecap="round"
										stroke-linejoin="round"
										class="h-3 w-3"
										aria-hidden="true"
									>
										<path d="m3 8 3 3 7-7" />
									</svg>

								{/if}

							</span>

							<span style={`color: ${sensor.color}`}>
								{@render sensorIcon(sensor.icon)}
							</span>

							<span class="text-[12px] font-medium">
								{sensor.label}
							</span>

						</button>

					{/each}

				</div>

				<!-- ZEITRAUM -->

				<div class="mt-4 border-t border-border pt-4">

					<h3 class="mb-3 text-xs font-semibold">

						{translate('Zeitraum', 'Time range', 'Periudha')}

					</h3>

					<div class="flex items-center gap-2 rounded-md border border-border px-3 py-2.5">

						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							class="h-5 w-5 shrink-0 text-primary"
							aria-hidden="true"
						>
							<circle cx="12" cy="12" r="9" />
							<path d="M12 6v6l4 2" />
						</svg>

						<select
							value={period}
							onchange={changePeriod}
							class="w-full cursor-pointer bg-transparent text-xs"
							aria-label={translate(
								'Zeitraum',
								'Time range',
								'Periudha'
							)}
						>

							<option value={15}>

								{translate(
									'Letzte 15 Minuten',
									'Last 15 minutes',
									'15 minutat e fundit'
								)}

							</option>

							<option value={30}>

								{translate(
									'Letzte 30 Minuten',
									'Last 30 minutes',
									'30 minutat e fundit'
								)}

							</option>

							<option value={60}>

								{translate(
									'Letzte 60 Minuten',
									'Last 60 minutes',
									'60 minutat e fundit'
								)}

							</option>

							<option value={180}>

								{translate(
									'Letzte 3 Stunden',
									'Last 3 hours',
									'3 orët e fundit'
								)}

							</option>

						</select>

					</div>

				</div>

				<!-- TOGGLES -->

				<div class="mt-5 space-y-4">

					<button
						type="button"
						role="switch"
						aria-checked={multipleSensors}
						onclick={toggleMultipleSensors}
						class="flex w-full items-center gap-3 text-left"
					>

						<span
							class={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
								multipleSensors
									? 'bg-primary'
									: 'bg-[#CBD1C7]'
							}`}
						>

							<span
								class={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
									multipleSensors
										? 'translate-x-4'
										: 'translate-x-0'
								}`}
							></span>

						</span>

						<span class="text-[11px]">

							{translate(
								'Mehrere Sensoren anzeigen',
								'Show multiple sensors',
								'Shfaq disa sensorë'
							)}

						</span>

					</button>

					<!-- OPTIMALBEREICH -->

					<button
						type="button"
						role="switch"
						aria-checked={showLimits}
						onclick={() => showLimits = !showLimits}
						class="flex w-full items-center gap-3 text-left"
					>

						<span
							class={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
								showLimits
									? 'bg-primary'
									: 'bg-[#CBD1C7]'
							}`}
						>

							<span
								class={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
									showLimits
										? 'translate-x-4'
										: 'translate-x-0'
								}`}
							></span>

						</span>

						<span class="text-[11px]">

							{translate(
								'Optimalbereich anzeigen',
								'Show optimal range',
								'Shfaq intervalin optimal'
							)}

						</span>

					</button>

					{#if showLimits}

						<div class="rounded-md border border-border bg-surface-muted/50 px-3 py-2.5">

							{#if activeOptimalRange}

								<p class="text-[10px] font-medium text-primary">

									{translate(
										'Vorläufiger Zielbereich',
										'Provisional target range',
										'Intervali paraprak i synuar'
									)}

								</p>

								<p class="mt-1 text-[11px] text-secondary-text">
									{activeSensor.label}
								</p>

								<p class="mt-1 text-xs font-semibold text-primary tabular-nums">

									{formatValue(activeOptimalRange.min)}
									–
									{formatValue(
										activeOptimalRange.max,
										activeSensor.unit
									)}

								</p>

							{:else}

								<p class="text-[10px] leading-relaxed text-secondary-text">

									{translate(
										'Für diesen Sensor ist noch kein Zielbereich definiert.',
										'No target range has been defined for this sensor yet.',
										'Për këtë sensor ende nuk është përcaktuar një interval i synuar.'
									)}

								</p>

							{/if}

						</div>

					{/if}

				</div>

			</aside>

			<!-- RECHTER HAUPTBEREICH -->

			<div class="min-w-0 space-y-4">

				<!-- HAUPTDIAGRAMM -->

				<section class="min-w-0 rounded-lg border border-border bg-surface p-4">

					<!-- DIAGRAMMKOPF -->

					<div class="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">

						<div class="flex items-center gap-3">

							<div
								class="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg"
								style={`background-color: ${activeSensor.background}; color: ${activeSensor.color}`}
							>
								{@render sensorIcon(activeSensor.icon, 'h-7 w-7')}
							</div>

							<div>

								<h2 class="text-[17px] font-semibold tracking-tight">
									{activeSensor.label}
								</h2>

								<p class="mt-0.5 text-[11px] text-secondary-text">

									{isLive
										? translate(
											'Echtzeitverlauf',
											'Real-time trend',
											'Ecuria në kohë reale'
										)
										: translate(
											'Letzter Messwertverlauf',
											'Latest measurement trend',
											'Ecuria e fundit e matjeve'
										)}

								</p>

							</div>

						</div>

						<!-- STATISTIK -->

						<div class="grid flex-1 grid-cols-2 items-center gap-y-3 sm:flex sm:justify-end">

							<div class="rounded-md bg-accent-light px-4 py-2.5">

								<p class="text-[10px] text-secondary-text">

									{isLive
										? translate('Aktuell', 'Current', 'Aktuale')
										: translate('Zuletzt', 'Latest', 'E fundit')}

								</p>

								<p class="mt-1 whitespace-nowrap text-[19px] font-semibold leading-none tracking-tight text-primary tabular-nums">

									{formatSensorValue(
										statistics.current,
										activeSensor
									)}

								</p>

							</div>

							<div class="px-4 sm:border-r sm:border-border">

								<p class="text-[10px] text-secondary-text">
									{m.dashboard_minimum()}
								</p>

								<p class="mt-1 whitespace-nowrap text-[16px] font-medium tabular-nums">

									{formatSensorValue(
										statistics.minimum,
										activeSensor
									)}

								</p>

							</div>

							<div class="px-4 sm:border-r sm:border-border">

								<p class="text-[10px] text-secondary-text">
									{m.dashboard_maximum()}
								</p>

								<p class="mt-1 whitespace-nowrap text-[16px] font-medium tabular-nums">

									{formatSensorValue(
										statistics.maximum,
										activeSensor
									)}

								</p>

							</div>

							<div class="px-4">

								<p class="text-[10px] text-secondary-text">
									{m.dashboard_average()}
								</p>

								<p class="mt-1 whitespace-nowrap text-[16px] font-semibold tabular-nums">

									{formatSensorValue(
										statistics.average,
										activeSensor
									)}

								</p>

							</div>

						</div>

					</div>

					<!-- LEGENDE UND DIAGRAMMTYP -->

					<div class="my-4 flex flex-wrap items-center justify-between gap-3">

						<div class="flex flex-wrap items-center gap-x-5 gap-y-2">

							{#each activeSensors as sensor}

								<button
									type="button"
									onclick={() => primarySensor = sensor.key}
									class="flex items-center gap-2 text-[11px] hover:underline"
									aria-pressed={primarySensor === sensor.key}
								>

									<span
										class="h-2.5 w-2.5 rounded-full"
										style={`background-color: ${sensor.color}`}
									></span>

									<span
										class={primarySensor === sensor.key
											? 'font-semibold'
											: 'font-medium text-secondary-text'}
									>
										{sensor.label}
									</span>

								</button>

							{/each}

							{#if showLimits && activeOptimalRange}

								<div class="flex items-center gap-2 text-[10px] text-secondary-text">

									<span class="h-3 w-5 rounded-sm border border-[#91A77D] bg-[#E1E9D9]"></span>

									<span>

										{translate(
											'Zielbereich',
											'Target range',
											'Intervali i synuar'
										)}:

										{formatValue(activeOptimalRange.min)}
										–
										{formatValue(
											activeOptimalRange.max,
											activeSensor.unit
										)}

									</span>

								</div>

							{/if}

						</div>

						<!-- LINIE / BALKEN -->

						<div class="flex rounded-md border border-border p-0.5">

							<button
								type="button"
								onclick={() => chartType = 'line'}
								aria-label={translate(
									'Liniendiagramm',
									'Line chart',
									'Grafik vijor'
								)}
								aria-pressed={chartType === 'line'}
								class={`flex h-8 w-10 items-center justify-center rounded transition-colors ${
									chartType === 'line'
										? 'bg-accent-light text-primary'
										: 'text-secondary-text hover:bg-surface-muted'
								}`}
							>

								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.6"
									stroke-linecap="round"
									stroke-linejoin="round"
									class="h-5 w-5"
									aria-hidden="true"
								>
									<path d="m3 17 6-7 5 4 7-9" />
									<circle cx="3" cy="17" r="1" />
									<circle cx="9" cy="10" r="1" />
									<circle cx="14" cy="14" r="1" />
									<circle cx="21" cy="5" r="1" />
								</svg>

							</button>

							<button
								type="button"
								onclick={() => chartType = 'bar'}
								aria-label={translate(
									'Balkendiagramm',
									'Bar chart',
									'Grafik me shtylla'
								)}
								aria-pressed={chartType === 'bar'}
								class={`flex h-8 w-10 items-center justify-center rounded transition-colors ${
									chartType === 'bar'
										? 'bg-accent-light text-primary'
										: 'text-secondary-text hover:bg-surface-muted'
								}`}
							>

								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.7"
									stroke-linecap="round"
									stroke-linejoin="round"
									class="h-5 w-5"
									aria-hidden="true"
								>
									<path d="M5 19V12M10 19V5M15 19V9M20 19V3" />
								</svg>

							</button>

						</div>

					</div>

					<!-- DIAGRAMM -->

					{#if visibleHistory.some(
						(row) => activeSensors.some(
							(sensor) => hasValue(row[sensor.key])
						)
					)}

						<div class="relative h-[280px] w-full xl:h-[320px]">

							<canvas
								use:chartAction={createChartConfig(
									visibleHistory,
									activeSensors,
									chartType,
									period,
									chartEnd,
									showLimits,
									primarySensor
								)}
								role="img"
								aria-label={activeSensor.label}
							></canvas>

						</div>

					{:else}

						<div class="flex h-[280px] flex-col items-center justify-center gap-3 xl:h-[320px]">

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.3"
								class="h-8 w-8 text-secondary-text"
								aria-hidden="true"
							>
								<path d="M3 3v18h18" />
								<path d="m6 15 4-5 4 3 6-7" />
							</svg>

							<p class="text-xs text-secondary-text">

								{translate(
									'Keine Messwerte im ausgewählten Zeitraum.',
									'No readings in the selected time range.',
									'Nuk ka matje në periudhën e zgjedhur.'
								)}

							</p>

						</div>

					{/if}

				</section>

				<!-- UNTERER BEREICH -->

				<div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,2.3fr)_minmax(220px,1fr)]">

					<!-- EINGEHENDE MESSWERTE -->

					<section class="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">

						<div class="flex items-center justify-between gap-3 px-4 py-4">

							<div class="flex items-center gap-2.5">

								<span class="text-primary">
									{@render sensorIcon('soil', 'h-6 w-6')}
								</span>

								<h2 class="text-sm font-semibold">

									{translate(
										'Eingehende Messwerte',
										'Incoming measurements',
										'Matjet hyrëse'
									)}

									{#if isLive}
										(Live)
									{/if}

								</h2>

							</div>

							<a
								href="/verlauf"
								class="shrink-0 text-[11px] font-medium text-primary hover:underline"
							>

								{m.header_history()} →

							</a>

						</div>

						<div class="overflow-x-auto px-3 pb-3">

							<table class="w-full whitespace-nowrap text-left text-[11px]">

								<thead class="bg-surface-muted text-primary-text">

									<tr>

										<th scope="col" class="rounded-l px-2.5 py-2 font-medium">

											{translate(
												'Zeit',
												'Time',
												'Koha'
											)}

										</th>

										{#each sensors as sensor}

											<th scope="col" class="px-2 py-2 text-right font-medium">
												{sensor.short}
											</th>

										{/each}

									</tr>

								</thead>

								<tbody>

									{#each recentMeasurements as row, index}

										<tr
											class={`border-b border-divider last:border-0 ${
												index === 0
													? 'bg-accent-light'
													: 'hover:bg-surface-muted/50'
											}`}
										>

											<td class="px-2.5 py-2.5 font-medium tabular-nums">
												{formatTime(row.measured_at, true)}
											</td>

											{#each sensors as sensor}

												<td class="px-2 py-2.5 text-right tabular-nums">

													{#if sensor.key === 'dli_est_mol'}

														{formatValue(row[sensor.key])}

													{:else}

														{formatSensorValue(
															row[sensor.key],
															sensor
														)}

													{/if}

												</td>

											{/each}

										</tr>

									{:else}

										<tr>

											<td colspan="7" class="py-8 text-center text-secondary-text">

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

					</section>

					<!-- SYSTEMSTATUS -->

					<section class="rounded-lg border border-border bg-surface p-4">

						<div class="flex items-center gap-3 border-b border-border pb-3">

							<span class="text-primary">
								{@render sensorIcon('leaf', 'h-7 w-7')}
							</span>

							<h2 class="text-sm font-semibold">

								{translate(
									'Systemstatus',
									'System status',
									'Gjendja e sistemit'
								)}

							</h2>

						</div>

						<div class="divide-y divide-divider">

							<!-- SENSOREN -->

							<div class="flex items-center justify-between gap-2 py-4">

								<p class="text-xs">

									{translate(
										'Sensoren',
										'Sensors',
										'Sensorët'
									)}

								</p>

								{@render statusIndicator(sensorSystemStatus)}

							</div>

							<!-- DATENÜBERTRAGUNG -->

							<div class="flex items-center justify-between gap-2 py-4">

								<p class="text-xs">

									{translate(
										'Datenübertragung',
										'Data transmission',
										'Transmetimi i të dhënave'
									)}

								</p>

								{@render statusIndicator(
									connectionError
										? 'fault'
										: isLive
											? 'ok'
											: 'unknown'
								)}

							</div>

							<!-- AKTUALISIERUNG -->

							<div class="flex items-center justify-between gap-2 py-4">

								<p class="text-xs">

									{translate(
										'Aktualisierung',
										'Refresh',
										'Përditësimi'
									)}

									(5 s)

								</p>

								<div class="flex items-center gap-2">

									<span
										class={`h-2 w-2 rounded-full ${
											autoRefresh
												? 'bg-success'
												: 'bg-inactive'
										}`}
									></span>

									<span
										class={`text-xs font-semibold ${
											autoRefresh
												? 'text-success'
												: 'text-secondary-text'
										}`}
									>

										{autoRefresh
											? translate('Aktiv', 'Active', 'Aktiv')
											: translate('Pausiert', 'Paused', 'Në pauzë')}

									</span>

								</div>

							</div>

						</div>

						<div class="rounded-md bg-surface-muted px-3 py-2.5">

							<p class="text-[10px] text-secondary-text">

								{translate(
									'Letzter Datenabruf',
									'Last data refresh',
									'Marrja e fundit e të dhënave'
								)}

							</p>

							<p class="mt-1 text-xs font-medium tabular-nums">
								{formatTime(lastRefresh, true)}
							</p>

						</div>

					</section>

				</div>

			</div>

		</div>

	</main>

</div>