<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Chart from 'chart.js/auto';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	const colors = {
		temperature: '#3F704D',
		humidity: '#45858C',
		soil: '#75863E',
		light: '#BD8B36',
		border: '#D5DBD0',
		text: '#606B61',
		primary: '#46613D'
	};

	function translate(de, en, sq) {
		const locale = getLocale();

		if (locale === 'en') return en;
		if (locale === 'sq') return sq;

		return de;
	}

	function currentLocale() {
		return getLocale() === 'en' ? 'en-US' : 'de-DE';
	}

	function formatValue(value, unit = '', digits = 1) {
		if (value == null || !Number.isFinite(Number(value))) {
			return '–';
		}

		const number = Number(value).toLocaleString(currentLocale(), {
			maximumFractionDigits: digits
		});

		return unit ? `${number} ${unit}` : number;
	}

	function formatDate(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		return date.toLocaleDateString(currentLocale(), {
			day: '2-digit',
			month: '2-digit',
			year: '2-digit'
		});
	}

	function formatTime(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		return date.toLocaleTimeString(currentLocale(), {
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function formatDateTime(value) {
		if (!value) return '–';

		return `${formatDate(value)} · ${formatTime(value)}`;
	}

	function formatChange(value, unit) {
		if (value == null) return '–';

		const sign = Number(value) > 0 ? '+' : '';

		return `${sign}${formatValue(value, unit)}`;
	}

	function getMeasurements(key) {
		return (data.chartHistory ?? [])
			.filter(
				(row) =>
					row[key] != null &&
					Number.isFinite(Number(row[key])) &&
					Number.isFinite(Number(row.time))
			)
			.map((row) => ({
				x: Number(row.time),
				y: Number(row[key])
			}))
			.sort((a, b) => a.x - b.x);
	}

	function getHealthColor(score) {
		if (score == null) return '#92988F';
		if (score >= 75) return '#4A773E';
		if (score >= 50) return '#BD8B36';

		return '#AD5248';
	}

	function imageAvailable(path) {
		return typeof path === 'string' && path.startsWith('/uploads/');
	}

	function isRecent(value) {
		if (!value) return false;

		const age = Date.now() - new Date(value).getTime();

		return age >= 0 && age < 120000;
	}

	// Sensorkarten

	let cards = $derived([
		{
			key: 'temperature',
			title: m.dashboard_air_temperature(),
			value: data.sensorData?.temperature,
			change: data.sensorChanges?.temperature,
			unit: '°C',
			changeUnit: '°C',
			color: colors.temperature,
			background: '#DBE9DA',
			digits: 1
		},
		{
			key: 'humidity',
			title: m.dashboard_humidity(),
			value: data.sensorData?.humidity,
			change: data.sensorChanges?.humidity,
			unit: '%',
			changeUnit: 'pp',
			color: colors.humidity,
			background: '#DCEBED',
			digits: 1
		},
		{
			key: 'soilMoisture',
			title: m.dashboard_soil_moisture(),
			value: data.sensorData?.soilMoisture,
			change: data.sensorChanges?.soilMoisture,
			unit: '%',
			changeUnit: 'pp',
			color: colors.soil,
			background: '#E6EBD1',
			digits: 1
		},
		{
			key: 'light',
			title: m.dashboard_light_level(),
			value: data.sensorData?.light,
			change: data.sensorChanges?.light,
			unit: 'lux',
			changeUnit: 'lux',
			color: colors.light,
			background: '#F4E8CE',
			digits: 0
		}
	]);

	// Pflanzengesundheit

	let healthScore = $derived(
		data.plantHealth?.health_score == null ||
			!Number.isFinite(Number(data.plantHealth.health_score))
			? null
			: Math.max(0, Math.min(100, Number(data.plantHealth.health_score)))
	);

	// Systemstatus

	let statusFresh = $derived(isRecent(data.statusData?.reported_at));
	let readingsFresh = $derived(isRecent(data.sensorData?.measuredAt));

	let systemOnline = $derived(
		statusFresh &&
			(data.statusData?.heartbeat_ok === true ||
				data.statusData?.heartbeat_ok === 1) &&
			!data.statusData?.estop_active &&
			!['SAFE_MODE', 'BOOT', 'SELFTEST'].includes(data.statusData?.mode)
	);

	// Temperaturverlauf

	let temperatureRows = $derived(getMeasurements('temperature'));

	let temperatureAverage = $derived(
		temperatureRows.length > 0
			? temperatureRows.reduce((sum, row) => sum + row.y, 0) /
				temperatureRows.length
			: null
	);

	let temperatureMinimum = $derived(
		temperatureRows.length > 0
			? Math.min(...temperatureRows.map((row) => row.y))
			: null
	);

	let temperatureMaximum = $derived(
		temperatureRows.length > 0
			? Math.max(...temperatureRows.map((row) => row.y))
			: null
	);

	let lightRows = $derived(data.lightHistory ?? []);

	// Sensorübersicht

	let sensorRows = $derived([
		{
			label: m.dashboard_air_temperature(),
			value: data.sensorData?.temperature,
			unit: '°C',
			color: colors.temperature
		},
		{
			label: m.dashboard_humidity(),
			value: data.sensorData?.humidity,
			unit: '%',
			color: colors.humidity
		},
		{
			label: m.dashboard_soil_moisture(),
			value: data.sensorData?.soilMoisture,
			unit: '%',
			color: colors.soil
		},
		{
			label: m.dashboard_soil_temperature(),
			value: data.sensorData?.soilTemperature,
			unit: '°C',
			color: colors.temperature
		},
		{
			label: m.dashboard_light_level(),
			value: data.sensorData?.light,
			unit: 'lux',
			color: colors.light
		},
		{
			label: m.dashboard_dli(),
			value: data.sensorData?.dli,
			unit: m.dashboard_dli_unit(),
			color: colors.light
		}
	]);

	// Komponentenstatus

	let componentRows = $derived([
		{
			label: m.dashboard_ventilation(),
			value: data.statusData?.fan_duty_pct,
			unit: '%'
		},
		{
			label: translate('Heizung', 'Heating', 'Ngrohja'),
			value: data.statusData?.heater_duty_pct,
			unit: '%'
		},
		{
			label: m.dashboard_irrigation(),
			value: data.statusData?.pump_water_ms,
			unit: 'ms'
		},
		{
			label: m.dashboard_lighting(),
			value: data.statusData?.led_duty_pct,
			unit: '%'
		}
	]);

	// Chart.js

	function chartAction(canvas, config) {
		const chart = new Chart(canvas, config);

		return {
			update(newConfig) {
				chart.data = newConfig.data;
				chart.options = newConfig.options;

				chart.update('none');
			},

			destroy() {
				chart.destroy();
			}
		};
	}

	// Temperaturdiagramm

	function temperatureConfig(rows) {
		return {
			type: 'line',

			data: {
				datasets: [
					{
						label: m.dashboard_air_temperature(),
						data: rows,

						borderColor: '#49633D',
						backgroundColor: 'rgba(73, 99, 61, 0.07)',

						borderWidth: 2,
						tension: 0,
						fill: true,

						pointRadius: rows.length === 1 ? 3 : 0,
						pointHoverRadius: 0
					}
				]
			},

			plugins: [
				{
					id: 'continuousTemperatureHover',

					afterEvent(chart, args) {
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
						if (chart.hoverX == null) return;

						const { ctx, chartArea, scales } = chart;
						const values = chart.data.datasets[0].data;

						if (!values.length) return;

						const hoveredTime =
							scales.x.getValueForPixel(chart.hoverX);

						let time = null;
						let temperature = null;
						let estimated = false;

						// Erster Messpunkt

						if (hoveredTime <= values[0].x) {
							time = values[0].x;
							temperature = values[0].y;
						}

						// Letzter Messpunkt

						else if (
							hoveredTime >= values[values.length - 1].x
						) {
							time = values[values.length - 1].x;
							temperature = values[values.length - 1].y;
						}

						// Zwischen zwei Messpunkten interpolieren

						else {
							for (let i = 0; i < values.length - 1; i++) {
								const start = values[i];
								const end = values[i + 1];

								if (
									hoveredTime >= start.x &&
									hoveredTime <= end.x &&
									end.x > start.x
								) {
									const progress =
										(hoveredTime - start.x) /
										(end.x - start.x);

									time = hoveredTime;

									temperature =
										start.y +
										progress * (end.y - start.y);

									estimated =
										progress > 0 && progress < 1;

									break;
								}
							}
						}

						if (temperature == null) return;

						const x = scales.x.getPixelForValue(time);
						const y = scales.y.getPixelForValue(temperature);

						const timeText = formatTime(time);

						const valueText =
							(estimated ? '≈ ' : '') +
							formatValue(temperature, '°C');

						ctx.save();

						// Vertikale Hilfslinie

						ctx.beginPath();
						ctx.setLineDash([3, 4]);
						ctx.strokeStyle = '#A3AD9D';
						ctx.lineWidth = 1;

						ctx.moveTo(x, chartArea.top);
						ctx.lineTo(x, chartArea.bottom);
						ctx.stroke();

						ctx.setLineDash([]);

						// Tooltip-Größe

						ctx.font = '500 12px "Instrument Sans"';

						const boxWidth = Math.max(
							76,
							ctx.measureText(valueText).width + 20
						);

						const boxHeight = 38;

						const boxX = Math.max(
							4,
							Math.min(
								x - boxWidth / 2,
								chart.width - boxWidth - 4
							)
						);

						const highestTemperature = values.reduce(
							(max, row) => Math.max(max, row.y),
							-Infinity
						);

						const highestY =
							scales.y.getPixelForValue(highestTemperature);

						const boxY = Math.max(
							4,
							Math.min(
								y - boxHeight - 12,
								highestY - boxHeight - 8
							)
						);

						// Verbindung zum Messpunkt

						ctx.beginPath();
						ctx.setLineDash([3, 3]);
						ctx.strokeStyle = '#A3AD9D';

						ctx.moveTo(
							Math.max(
								boxX + 6,
								Math.min(x, boxX + boxWidth - 6)
							),
							boxY + boxHeight
						);

						ctx.lineTo(x, y);
						ctx.stroke();

						ctx.setLineDash([]);

						// Tooltip

						ctx.fillStyle = '#46613D';

						ctx.beginPath();
						ctx.roundRect(
							boxX,
							boxY,
							boxWidth,
							boxHeight,
							4
						);
						ctx.fill();

						ctx.textAlign = 'center';
						ctx.textBaseline = 'middle';
						ctx.fillStyle = '#FFFFFF';

						ctx.font = '400 10px "Instrument Sans"';

						ctx.fillText(
							timeText,
							boxX + boxWidth / 2,
							boxY + 11
						);

						ctx.font = '600 12px "Instrument Sans"';

						ctx.fillText(
							valueText,
							boxX + boxWidth / 2,
							boxY + 26
						);

						// Markierter Punkt

						ctx.beginPath();
						ctx.arc(x, y, 4, 0, Math.PI * 2);

						ctx.fillStyle = '#49633D';
						ctx.fill();

						ctx.strokeStyle = '#FFFFFF';
						ctx.lineWidth = 1.5;
						ctx.stroke();

						ctx.restore();
					}
				}
			],

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				parsing: false,
				locale: currentLocale(),

				layout: {
					padding: {
						top: 46,
						right: 10,
						left: 0,
						bottom: 0
					}
				},

				events: [
					'mousemove',
					'mouseout',
					'click',
					'touchstart',
					'touchmove'
				],

				plugins: {
					legend: {
						display: false
					},

					tooltip: {
						enabled: false
					}
				},

				scales: {
					x: {
						type: 'linear',

						grid: {
							display: false,
							drawTicks: false
						},

						border: {
							color: '#C5CCC1'
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 7,
							maxRotation: 0,
							padding: 8,

							font: {
								family: 'Instrument Sans',
								size: 11
							},

							callback(value) {
								return formatTime(value);
							}
						}
					},

					y: {
						grace: '5%',

						title: {
							display: true,

							text: translate(
								'Temperatur (°C)',
								'Temperature (°C)',
								'Temperatura (°C)'
							),

							color: colors.text,

							font: {
								family: 'Instrument Sans',
								size: 11,
								weight: '500'
							}
						},

						grid: {
							color: '#E2E6DC',
							lineWidth: 1,
							drawTicks: false
						},

						border: {
							display: false
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 5,
							padding: 7,

							font: {
								family: 'Instrument Sans',
								size: 11
							},

							callback(value) {
								return formatValue(value);
							}
						}
					}
				}
			}
		};
	}

	// Lichtstärke

	function lightConfig(rows) {
		return {
			type: 'bar',

			data: {
				labels: rows.map((row) => formatTime(row.time)),

				datasets: [
					{
						label: m.dashboard_light_intensity(),
						data: rows.map((row) => row.value),

						backgroundColor: '#B99A5E',
						hoverBackgroundColor: '#9B793D',

						borderWidth: 0,
						borderRadius: 0,

						barPercentage: 0.85,
						categoryPercentage: 0.85,
						maxBarThickness: 48
					}
				]
			},

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				locale: currentLocale(),

				layout: {
					padding: {
						top: 8,
						right: 8,
						left: 0,
						bottom: 0
					}
				},

				interaction: {
					mode: 'index',
					intersect: false
				},

				plugins: {
					legend: {
						display: false
					},

					tooltip: {
						displayColors: false,

						backgroundColor: '#46613D',
						titleColor: '#FFFFFF',
						bodyColor: '#FFFFFF',

						titleAlign: 'center',
						bodyAlign: 'center',

						padding: 9,
						cornerRadius: 4,

						titleFont: {
							family: 'Instrument Sans',
							size: 11,
							weight: '400'
						},

						bodyFont: {
							family: 'Instrument Sans',
							size: 12,
							weight: '600'
						},

						callbacks: {
							title(items) {
								return formatDateTime(
									rows[items[0]?.dataIndex]?.time
								);
							},

							label(context) {
								return formatValue(
									context.parsed.y,
									'lux',
									0
								);
							}
						}
					}
				},

				scales: {
					x: {
						grid: {
							display: false,
							drawTicks: false
						},

						border: {
							color: '#C5CCC1'
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 9,
							maxRotation: 0,
							padding: 7,

							font: {
								family: 'Instrument Sans',
								size: 11
							}
						}
					},

					y: {
						beginAtZero: true,

						title: {
							display: true,

							text: translate(
								'Lichtstärke (lux)',
								'Light intensity (lux)',
								'Intensiteti i dritës (lux)'
							),

							color: colors.text,

							font: {
								family: 'Instrument Sans',
								size: 11,
								weight: '500'
							}
						},

						grid: {
							color: '#E2E6DC',
							lineWidth: 1,
							drawTicks: false
						},

						border: {
							color: '#C5CCC1'
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 7,
							padding: 7,

							font: {
								family: 'Instrument Sans',
								size: 11
							},

							callback(value) {
								return formatValue(value, '', 0);
							}
						}
					}
				}
			}
		};
	}

	// Gesundheitsdiagramm

	function healthConfig(score) {
		const value = score ?? 0;

		return {
			type: 'doughnut',

			data: {
				datasets: [
					{
						data: [value, 100 - value],

						backgroundColor: [
							getHealthColor(score),
							'#E2E7DD'
						],

						borderWidth: 0
					}
				]
			},

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				cutout: '79%',

				plugins: {
					legend: {
						display: false
					},

					tooltip: {
						enabled: false
					}
				}
			}
		};
	}
	function getSensorStatus() {
	return {
		label: translate('Unbekannt', 'Unknown', 'E panjohur'),
		color: '#92988F'
	};
	}
	function activityColor(severity) {
		if (severity === 'critical') return 'bg-danger';
		if (severity === 'warning') return 'bg-warning';

		return 'bg-primary';
	}

	onMount(() => {
		Chart.defaults.font.family = 'Instrument Sans';

		const interval = setInterval(() => {
			invalidateAll();
		}, 5000);

		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>Dashboard · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="dashboard" />

	<main class="mx-auto max-w-[1600px] pb-3 pt-3">

		<!-- SEITENKOPF -->

		<div class="mb-3 flex flex-wrap items-center justify-end gap-3">

			<div class="flex flex-wrap items-center gap-2">

				<div
					class={`flex items-center gap-2 rounded-md border px-3 py-2 ${
						systemOnline
							? 'border-success/20 bg-success-light'
							: 'border-border bg-surface'
					}`}
				>
					<span
						class={`h-2 w-2 rounded-full ${
							systemOnline ? 'bg-success' : 'bg-inactive'
						}`}
					></span>

					<div>
						<p class="text-[11px] font-semibold">
							{systemOnline
								? m.control_status_active()
								: m.control_status_unavailable()}
						</p>

						<p class="text-[10px] text-secondary-text">
							{data.statusData?.device_id ?? 'BioBox'}
						</p>
					</div>
				</div>

				<div class="rounded-md border border-border bg-surface px-3 py-2">

					<p class="text-[10px] text-secondary-text">
						{m.dashboard_last_measurement()}
					</p>

					<p class="text-xs font-semibold tabular-nums">
						{formatDateTime(data.sensorData?.measuredAt)}
					</p>

				</div>

			</div>

		</div>

		<!-- HISTORISCHE DATEN -->

		{#if !readingsFresh && data.sensorData?.measuredAt}

			<div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-warning/20 bg-warning-light px-3 py-2">

				<span class="h-1.5 w-1.5 rounded-full bg-warning"></span>

				<p class="text-[11px] font-semibold text-warning">
					{m.dashboard_history_title()}
				</p>

				<p class="text-[11px] text-secondary-text">
					{translate(
						'Es werden die zuletzt verfügbaren Messwerte angezeigt.',
						'The latest available measurements are displayed.',
						'Shfaqen matjet e fundit të disponueshme.'
					)}
				</p>

				<span class="ml-auto text-[10px] text-secondary-text">
					{formatDateTime(data.sensorData.measuredAt)}
				</span>

			</div>

		{/if}

		<!-- WARNUNGEN -->

		{#if data.latestAlert}

			<a
				href="/warnungen"
				class="mb-3 flex items-center justify-between gap-3 rounded-md border border-danger/20 bg-danger-light px-3 py-2 text-[11px] text-danger"
			>

				<span class="font-medium">
					{data.latestAlert.message}
				</span>

				<span class="shrink-0 font-semibold">
					{m.header_alerts()} →
				</span>

			</a>

		{/if}

		<!-- MESSWERTE -->

		<div class="mb-2 flex items-center justify-between">

			<h2 class="text-xs font-semibold">
				{readingsFresh
					? m.dashboard_readings()
					: translate(
						'Letzte Messwerte',
						'Latest measurements',
						'Matjet e fundit'
					)}
			</h2>

			<a
				href="/live-daten"
				class="text-[11px] font-medium text-primary hover:underline"
			>
				{m.dashboard_all_readings()} →
			</a>

		</div>

		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">

			{#each cards as card}

				<section class="flex min-w-0 items-center gap-3.5 rounded-lg border border-border bg-surface px-4 py-3.5">

					<!-- SENSOR ICON -->

					<div
						class="flex h-11 w-11 shrink-0 items-center justify-center rounded-md"
						style={`background-color: ${card.background}; color: ${card.color}`}
					>

						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.4"
							stroke-linecap="round"
							stroke-linejoin="round"
							class="h-6 w-6"
							aria-hidden="true"
						>

							{#if card.key === 'temperature'}

								<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z" />
								<path d="M12 9v8" />

							{:else if card.key === 'humidity'}

								<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z" />

							{:else if card.key === 'soilMoisture'}

								<path d="m12 3 9 5-9 5-9-5 9-5Z" />
								<path d="m3 12 9 5 9-5M3 16l9 5 9-5" />

							{:else}

								<circle cx="12" cy="12" r="4" />
								<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />

							{/if}

						</svg>

					</div>

					<!-- SENSOR INFORMATION -->

					<div class="min-w-0 flex-1">

						<p class="text-[12px] font-medium text-secondary-text">
							{card.title}
						</p>

						<div class="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">

							<div class="flex items-baseline gap-1 whitespace-nowrap">

								<span class="text-[25px] font-semibold leading-none tracking-[-0.035em] tabular-nums">
									{formatValue(card.value, '', card.digits)}
								</span>

								{#if card.value != null}

									<span class="text-[13px] font-medium text-secondary-text">
										{card.unit}
									</span>

								{/if}

							</div>

							{#if card.change != null}

								<span
									class="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium tabular-nums"
									style={`color: ${card.color}`}
									title={translate(
										'Zur vorherigen Messung',
										'Since previous reading',
										'Nga matja e mëparshme'
									)}
								>

									{formatChange(card.change, card.changeUnit)}

									{#if card.change > 0}
										↑
									{:else if card.change < 0}
										↓
									{/if}

								</span>

							{/if}

						</div>

					</div>

				</section>

			{/each}

		</div>

		<!-- DATENANALYSE -->

		<div class="mb-2 mt-4 flex items-center justify-between">

			<h2 class="text-xs font-semibold">
				{m.dashboard_analysis()}
			</h2>

			{#if data.chartHistory?.length > 0}

				<p class="text-[10px] text-secondary-text">
					{formatDate(data.chartEnd - 86400000)}
					–
					{formatDate(data.chartEnd)}
				</p>

			{/if}

		</div>

		<div class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-[1.8fr_1fr_1fr]">

			<!-- TEMPERATURVERLAUF -->

			<section class="min-w-0 rounded-lg border border-border bg-surface p-3 md:col-span-2 xl:col-span-1">

				<div class="flex flex-wrap items-start justify-between gap-2">

					<div class="min-w-0">

						<h3 class="text-sm font-semibold">
							{translate(
								'Temperaturverlauf',
								'Temperature trend',
								'Ecuria e temperaturës'
							)}
						</h3>

						<p class="mt-0.5 text-[10px] text-secondary-text">
							{translate(
								'Entwicklung der Umgebungstemperatur',
								'Air temperature over time',
								'Ecuria e temperaturës së ambientit'
							)}
						</p>

					</div>

					<a
						href="/verlauf"
						class="flex shrink-0 items-center gap-2 rounded-md border border-border px-3 py-2 text-[11px] font-medium text-primary transition-colors hover:bg-accent-light"
					>
						{m.dashboard_open_history()}

						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.5"
							stroke-linecap="round"
							stroke-linejoin="round"
							class="h-4 w-4"
							aria-hidden="true"
						>
							<path d="M5 12h14M12 5l7 7-7 7" />
						</svg>

					</a>

				</div>

				{#if temperatureRows.length > 0}

					<div class="relative mt-2 h-[210px] w-full">

						<canvas
							use:chartAction={temperatureConfig(temperatureRows)}
							role="img"
							aria-label={m.dashboard_temperature_chart()}
						></canvas>

					</div>

				{:else}

					<div class="flex h-[218px] items-center justify-center text-center text-xs text-secondary-text">
						{m.dashboard_no_temperature_data()}
					</div>

				{/if}

				<!-- TEMPERATURSTATISTIK -->

				<div class="mt-2 grid grid-cols-4 divide-x divide-border border-t border-border pt-2.5">

					<div>

						<p class="text-[10px] text-secondary-text">
							{m.dashboard_average()}
						</p>

						<p class="mt-0.5 text-xs font-semibold tabular-nums">
							{formatValue(temperatureAverage, '°C')}
						</p>

					</div>

					<div class="pl-3">

						<p class="text-[10px] text-secondary-text">
							{m.dashboard_minimum()}
						</p>

						<p class="mt-0.5 text-xs font-semibold tabular-nums">
							{formatValue(temperatureMinimum, '°C')}
						</p>

					</div>

					<div class="pl-3">

						<p class="text-[10px] text-secondary-text">
							{m.dashboard_maximum()}
						</p>

						<p class="mt-0.5 text-xs font-semibold tabular-nums">
							{formatValue(temperatureMaximum, '°C')}
						</p>

					</div>

					<div class="pl-3">

						<p class="text-[10px] text-secondary-text">
							{m.dashboard_points()}
						</p>

						<p class="mt-0.5 text-xs font-semibold tabular-nums">
							{temperatureRows.length}
						</p>

					</div>

				</div>

			</section>

			<!-- PFLANZENGESUNDHEIT -->

			<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-3">

				<div class="flex items-start justify-between gap-2">

					<div>

						<h3 class="text-sm font-semibold">
							{m.plant_health()}
						</h3>

						<p class="mt-0.5 text-[11px] text-secondary-text">
							{m.plant_health_result()}
						</p>

					</div>

					<a
						href="/pflanzenanalyse"
						class="text-sm text-primary hover:underline"
						aria-label={m.plant_health()}
					>
						→
					</a>

				</div>

				<div class="my-3 flex flex-1 flex-wrap items-center justify-center gap-5 px-2">

					<div class="relative h-[140px] w-[140px] shrink-0">

						<canvas
							use:chartAction={healthConfig(healthScore)}
							role="img"
							aria-label={m.plant_health()}
						></canvas>

						<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">

							<span class="text-[34px] font-semibold leading-none tracking-tight">
								{formatValue(healthScore)}
							</span>

							<span class="mt-1 text-[11px] text-secondary-text">
								/ 100
							</span>

						</div>

					</div>

					<div class="min-w-[100px] space-y-3">

						<div>

							<p class="text-[11px] text-secondary-text">
								{m.plant_coverage()}
							</p>

							<p class="text-[14px] font-semibold text-primary">
								{formatValue(
									data.plantHealth?.canopy_cover_pct,
									'%'
								)}
							</p>

						</div>

						<div>

							<p class="text-[11px] text-secondary-text">
								{m.plant_yellowing()}
							</p>

							<p class="text-[14px] font-semibold text-warning">
								{formatValue(
									data.plantHealth?.yellow_fraction_pct,
									'%'
								)}
							</p>

						</div>

						<div>

							<p class="text-[11px] text-secondary-text">
								{m.plant_leaf_area()}
							</p>

							<p class="text-[14px] font-semibold text-primary">
								{formatValue(
									data.plantHealth?.leaf_area_cm2,
									'cm²'
								)}
							</p>

						</div>

					</div>

				</div>

				<div class="flex items-center justify-between gap-2 border-t border-border pt-2">

					{#if data.plantHealth?.health_category}

						<span
							class="rounded px-2 py-1 text-[10px] font-semibold"
							style={`color: ${getHealthColor(healthScore)}; background-color: ${getHealthColor(healthScore)}20`}
						>
							{data.plantHealth.health_category}
						</span>

					{:else}

						<p class="text-[11px] text-secondary-text">
							{m.plant_no_health_rating()}
						</p>

					{/if}

					{#if data.plantHealth?.health_status === 'provisional_reference' || (healthScore !== null && !data.plantHealth?.reference_approved_at)}
						<span class="text-right text-[10px] text-warning">
							{translate('Vorläufige Referenz', 'Provisional reference', 'Referencë paraprake')}
						</span>
					{/if}

				</div>

				<div class="mt-2 flex items-center justify-between gap-2 text-[10px]">

					<span class="text-secondary-text">
						{m.plant_health_trend()}
					</span>

					<span class="font-semibold">
						{formatChange(
							data.plantHealth?.health_trend_24h,
							''
						)}
					</span>

				</div>

			</section>

			<!-- PFLANZENBILD -->

			<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-3">

				<h3 class="text-sm font-semibold">
					{translate('Letzte analysierte Aufnahme', 'Latest analysed image', 'Imazhi i fundit i analizuar')}
				</h3>

				<p class="mt-0.5 text-[11px] text-secondary-text">
					{translate('Aufnahme zur angezeigten Gesundheitsbewertung', 'Image corresponding to the health assessment', 'Imazhi që i përket vlerësimit të shëndetit')}
				</p>

				<div class="relative mt-3 min-h-[185px] flex-1 overflow-hidden rounded-md border border-border bg-surface-muted">

					{#if imageAvailable(data.latestImage?.file_path)}

						<img
							src={data.latestImage.file_path}
							alt={m.plant_image_alt()}
							class="absolute inset-0 h-full w-full object-contain"
						/>

					{:else}

						<div class="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center">

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.4"
								class="h-7 w-7 text-secondary-text"
								aria-hidden="true"
							>
								<rect x="3" y="3" width="18" height="18" rx="2" />
								<circle cx="8" cy="8" r="1.5" />
								<path d="m3 17 6-6 4 4 3-3 5 5" />
							</svg>

							<p class="text-[11px] text-secondary-text">
								{m.plant_no_image()}
							</p>

						</div>

					{/if}

				</div>

				<div class="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">

					<span class="text-secondary-text">
						{m.plant_capture_time()}
					</span>

					<span class="font-medium tabular-nums">
						{formatDateTime(data.latestImage?.captured_at)}
					</span>

				</div>

				<div class="pt-3">

					<a
						href="/pflanzenanalyse"
						class="flex items-center justify-between rounded-md bg-accent-light px-3 py-2 text-[11px] font-semibold text-primary hover:bg-sage/30"
					>

						{translate(
							'Pflanzenanalyse öffnen',
							'Open plant analysis',
							'Hap analizën e bimës'
						)}

						<span>→</span>

					</a>

				</div>

			</section>

		</div>

		<!-- UNTERE REIHE -->

		<div class="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">

			<!-- LICHTINTENSITÄT -->

			<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-3">

				<div>

					<h3 class="text-sm font-semibold">
						{translate(
							'Lichtstärke (Tagesverlauf)',
							'Light intensity (daily trend)',
							'Intensiteti i dritës gjatë ditës'
						)}
					</h3>

					<p class="mt-0.5 text-[10px] text-secondary-text">
						{translate(
							'Durchschnittliche Lichtintensität pro Stunde.',
							'Average light intensity per hour.',
							'Intensiteti mesatar i dritës për orë.'
						)}
					</p>

				</div>

				{#if lightRows.length > 0}

					<div class="relative mt-3 min-h-[170px] w-full flex-1">

						<canvas
							use:chartAction={lightConfig(lightRows)}
							role="img"
							aria-label={m.dashboard_light_intensity()}
							class="absolute inset-0"
						></canvas>

					</div>

				{:else}

					<div class="flex min-h-[170px] flex-1 items-center justify-center text-center text-xs text-secondary-text">
						{m.dashboard_no_light_readings()}
					</div>

				{/if}

			</section>

			<!-- SENSORÜBERSICHT -->

<section class="min-w-0 rounded-lg border border-border bg-surface p-3">

	<div class="flex items-start justify-between gap-2">

		<div>
			<h3 class="text-sm font-semibold">
				{translate(
					'Sensorübersicht',
					'Sensor overview',
					'Pasqyra e sensorëve'
				)}
			</h3>

			<p class="mt-0.5 text-[10px] text-secondary-text">
				{translate(
					'Neueste Messwerte aller Sensoren.',
					'Latest readings from all sensors.',
					'Matjet e fundit nga të gjithë sensorët.'
				)}
			</p>
		</div>

		<a
			href="/live-daten"
			class="text-[11px] font-medium text-primary hover:underline"
		>
			{m.alerts_all()} →
		</a>

	</div>

	<div class="mt-3 overflow-x-auto">

		<table class="w-full text-left text-[11px]">

			<thead class="bg-surface-muted text-[11px] font-medium text-primary-text">

				<tr>
					<th scope="col" class="rounded-l-md px-2.5 py-2">
						Sensor
					</th>

					<th scope="col" class="px-2.5 py-2 text-right">
						{translate('Wert', 'Value', 'Vlera')}
					</th>

					<th scope="col" class="rounded-r-md px-2.5 py-2 text-right">
						Status
					</th>
				</tr>

			</thead>

			<tbody class="divide-y divide-divider">

				{#each sensorRows as sensor, index}

					{@const status = getSensorStatus()}

					<tr class="transition-colors hover:bg-surface-muted/40">

						<!-- SENSOR -->

						<td class="px-2.5 py-2">

							<div class="flex items-center gap-2.5">

								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									class="h-[18px] w-[18px] shrink-0"
									style={`color: ${sensor.color}`}
									aria-hidden="true"
								>

									{#if index === 0 || index === 3}

										<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z" />
										<path d="M12 9v8" />

									{:else if index === 1}

										<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z" />

									{:else if index === 2}

										<path d="m12 3 9 5-9 5-9-5 9-5Z" />
										<path d="m3 12 9 5 9-5M3 16l9 5 9-5" />

									{:else if index === 4}

										<circle cx="12" cy="12" r="4" />
										<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />

									{:else}

										<circle cx="12" cy="12" r="9" />
										<path d="M12 7v5l3 2" />

									{/if}

								</svg>

								<span class="font-medium text-primary-text">
									{sensor.label}
								</span>

							</div>

						</td>

						<!-- MESSWERT -->

						<td class="whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums">

							{formatValue(sensor.value, sensor.unit)}

						</td>

						<!-- SENSORSTATUS -->

						<td class="px-2.5 py-2">

							<div class="flex items-center justify-end gap-1.5 whitespace-nowrap">

								<span
									class="h-1.5 w-1.5 shrink-0 rounded-full"
									style={`background-color: ${status.color}`}
								></span>

								<span class="text-[10px] font-medium text-secondary-text">
									{status.label}
								</span>

							</div>

						</td>

					</tr>

				{/each}

			</tbody>

		</table>

	</div>

</section>

			<!-- LETZTE AKTIVITÄTEN -->

			<section class="min-w-0 rounded-lg border border-border bg-surface p-3">

				<div class="flex items-center justify-between gap-2">

					<h3 class="text-sm font-semibold">
						{translate(
							'Letzte Aktivitäten',
							'Recent activity',
							'Aktivitetet e fundit'
						)}
					</h3>

					<a
						href="/warnungen"
						class="text-[11px] font-medium text-primary hover:underline"
					>
						{m.alerts_all()} →
					</a>

				</div>

				<p class="mt-0.5 text-[10px] text-secondary-text">
					{m.alerts_system_messages()}
				</p>

				{#if data.activities?.length > 0}

					<div class="mt-2 max-h-[155px] divide-y divide-divider overflow-y-auto">

						{#each data.activities as activity}

							<div class="flex items-start gap-2 py-2.5">

								<div class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-muted">

									<span
										class={`h-2 w-2 rounded-full ${activityColor(activity.severity)}`}
									></span>

								</div>

								<div class="min-w-0 flex-1">

									<p class="text-[11px] font-medium leading-4">
										{activity.message}
									</p>

									<p class="mt-0.5 text-[10px] text-secondary-text">
										{formatDateTime(activity.created_at)}
									</p>

								</div>

								{#if activity.is_resolved}

									<span class="rounded bg-success-light px-2 py-1 text-[9px] font-medium text-success">
										{m.alerts_resolved()}
									</span>

								{/if}

							</div>

						{/each}

					</div>

				{:else}

					<div class="flex h-[140px] items-center justify-center text-center text-xs text-secondary-text">
						{m.alerts_no_messages()}
					</div>

				{/if}

			</section>

		</div>

		<!-- KOMPONENTENSTATUS -->

		<section class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-border bg-surface px-3 py-3">

			<div class="shrink-0">

				<h3 class="text-xs font-semibold">
					{m.dashboard_component_status()}
				</h3>

				<p class="mt-0.5 text-[10px] text-secondary-text">

					{m.dashboard_mode()}:

					{statusFresh
						? data.statusData?.mode ?? m.dashboard_unknown()
						: m.dashboard_unknown()}

				</p>

			</div>

			<div class="hidden h-7 w-px bg-border lg:block"></div>

			<div class="grid min-w-0 flex-1 grid-cols-2 gap-3 lg:grid-cols-4">

				{#each componentRows as component}

					<div class="flex items-center gap-2">

						<span
							class={`h-2 w-2 shrink-0 rounded-full ${
								statusFresh &&
								component.unit !== 'ms' &&
								component.value != null &&
								Number(component.value) > 0
									? 'bg-success'
									: 'bg-inactive'
							}`}
						></span>

						<div>

							<p class="text-[10px] text-secondary-text">
								{component.label}
							</p>

							<p class="text-[11px] font-semibold">

								{#if statusFresh}

									{formatValue(
										component.value,
										component.unit
									)}

								{:else}

									{m.dashboard_unknown()}

								{/if}

							</p>

						</div>

					</div>

				{/each}

			</div>

			<p class="text-[10px] text-secondary-text">
				{m.dashboard_refresh()}
			</p>

		</section>

	</main>

</div>