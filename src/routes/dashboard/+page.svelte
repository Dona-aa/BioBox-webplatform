<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Chart from 'chart.js/auto';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	const colors = {
		temperature: '#47634D',
		humidity: '#64898B',
		soil: '#879365',
		light: '#B58B60',
		border: '#D6D8D0',
		text: '#68716A',
		primary: '#526B46'
	};

	function currentLocale() {
		return getLocale() === 'en' ? 'en-US' : 'de-DE';
	}

	function formatValue(value, unit = '') {
		if (value == null || !Number.isFinite(Number(value))) {
			return '–';
		}

		const number = Number(value).toLocaleString(currentLocale(), {
			maximumFractionDigits: 1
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

	function formatChange(value, unit) {
		if (value == null) return '–';

		const sign = value > 0 ? '+' : '';

		return `${sign}${formatValue(value, unit)}`;
	}

	function getHealthColor(score) {
		if (score == null) return '#92988F';
		if (score >= 75) return '#526B46';
		if (score >= 50) return '#A47C39';

		return '#A6534C';
	}

	function imageAvailable(path) {
		return typeof path === 'string' && path.startsWith('/uploads/');
	}

	function getGreeting() {
		const language = getLocale();
		const username = data.username;

		if (!username) {
			return m.dashboard_overview();
		}

		if (language === 'en') {
			return `Welcome back, ${username}.`;
		}

		if (language === 'sq') {
			return `Mirë se u riktheve, ${username}.`;
		}

		return `Willkommen zurück, ${username}.`;
	}

	function getActivityTitle() {
		if (getLocale() === 'en') return 'Recent activity';
		if (getLocale() === 'sq') return 'Aktivitetet e fundit';

		return 'Letzte Aktivitäten';
	}

	function getImageLinkText() {
		if (getLocale() === 'en') return 'Open plant analysis';
		if (getLocale() === 'sq') return 'Hap analizën e bimës';

		return 'Pflanzenanalyse öffnen';
	}

	let cards = $derived([
		{
			key: 'temperature',
			title: m.dashboard_air_temperature(),
			value: data.sensorData?.temperature,
			change: data.sensorChanges?.temperature,
			unit: '°C',
			changeUnit: '°C',
			color: colors.temperature
		},
		{
			key: 'humidity',
			title: m.dashboard_humidity(),
			value: data.sensorData?.humidity,
			change: data.sensorChanges?.humidity,
			unit: '%',
			changeUnit: 'pp',
			color: colors.humidity
		},
		{
			key: 'soilMoisture',
			title: m.dashboard_soil_moisture(),
			value: data.sensorData?.soilMoisture,
			change: data.sensorChanges?.soilMoisture,
			unit: '%',
			changeUnit: 'pp',
			color: colors.soil
		},
		{
			key: 'light',
			title: m.dashboard_light_level(),
			value: data.sensorData?.light,
			change: data.sensorChanges?.light,
			unit: 'lux',
			changeUnit: 'lux',
			color: colors.light
		}
	]);

	let healthScore = $derived(
		data.plantHealth?.health_score == null
			? null
			: Math.max(0, Math.min(100, Number(data.plantHealth.health_score)))
	);

	let statusAvailable = $derived(
		Boolean(data.statusData?.reported_at)
	);

	let systemOnline = $derived(
		statusAvailable &&
			data.statusData?.heartbeat_ok === true &&
			!data.statusData?.estop_active &&
			!['SAFE_MODE', 'BOOT', 'SELFTEST'].includes(data.statusData?.mode) &&
			Date.now() - new Date(data.statusData.reported_at).getTime() >= 0 &&
			Date.now() - new Date(data.statusData.reported_at).getTime() < 120000
	);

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

	let sensorRows = $derived([
		{
			label: m.dashboard_air_temperature(),
			value: data.sensorData?.temperature,
			unit: '°C'
		},
		{
			label: m.dashboard_humidity(),
			value: data.sensorData?.humidity,
			unit: '%'
		},
		{
			label: m.dashboard_soil_moisture(),
			value: data.sensorData?.soilMoisture,
			unit: '%'
		},
		{
			label: m.dashboard_soil_temperature(),
			value: data.sensorData?.soilTemperature,
			unit: '°C'
		},
		{
			label: m.dashboard_light_level(),
			value: data.sensorData?.light,
			unit: 'lux'
		},
		{
			label: m.dashboard_dli(),
			value: data.sensorData?.dli,
			unit: m.dashboard_dli_unit()
		}
	]);

	let componentRows = $derived([
		{
			label: m.dashboard_ventilation(),
			value: data.statusData?.fan_duty_pct,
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

	// Chart.js: Diagramme erstellen und aktualisieren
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

	function sparklineConfig(key, color) {
		return {
			type: 'line',

			data: {
				datasets: [
					{
						data: getMeasurements(key).slice(-40),
						borderColor: color,
						borderWidth: 1.6,
						pointRadius: 0,
						tension: 0.15,
						fill: false
					}
				]
			},

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				parsing: false,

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
						display: false
					},

					y: {
						display: false
					}
				}
			}
		};
	}

	function temperatureConfig(rows) {
		return {
			type: 'line',

			data: {
				datasets: [
					{
						label: m.dashboard_air_temperature(),
						data: rows,
						borderColor: colors.temperature,
						backgroundColor: 'rgba(71, 99, 77, 0.07)',
						borderWidth: 2,
						pointRadius: rows.length === 1 ? 4 : 0,
						pointHoverRadius: 5,
						tension: 0.15,
						fill: true
					}
				]
			},

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				parsing: false,
				locale: currentLocale(),

				interaction: {
					mode: 'nearest',
					intersect: false
				},

				plugins: {
					legend: {
						display: false
					},

					tooltip: {
						backgroundColor: '#202E23',
						padding: 12,

						callbacks: {
							title(items) {
								return formatDateTime(items[0]?.parsed.x);
							},

							label(context) {
								return formatValue(context.parsed.y, '°C');
							}
						}
					}
				},

				scales: {
					x: {
						type: 'linear',
						grid: {
							display: false
						},

						border: {
							color: colors.border
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 6,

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
						grid: {
							color: '#E2E3DC'
						},

						border: {
							display: false
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 5,

							font: {
								family: 'Instrument Sans',
								size: 11
							},

							callback(value) {
								return formatValue(value, '°C');
							}
						}
					}
				}
			}
		};
	}

	function lightConfig(rows) {
		return {
			type: 'bar',

			data: {
				labels: rows.map((row) => formatTime(row.time)),

				datasets: [
					{
						label: m.dashboard_light_intensity(),
						data: rows.map((row) => row.value),
						backgroundColor: '#A68B6D',
						hoverBackgroundColor: '#8E7354',
						borderRadius: 2,
						maxBarThickness: 24
					}
				]
			},

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				locale: currentLocale(),

				plugins: {
					legend: {
						display: false
					},

					tooltip: {
						backgroundColor: '#202E23',
						padding: 10,

						callbacks: {
							title(items) {
								const row = rows[items[0].dataIndex];

								return formatDateTime(row?.time);
							},

							label(context) {
								return formatValue(context.parsed.y, 'lux');
							}
						}
					}
				},

				scales: {
					x: {
						grid: {
							display: false
						},

						border: {
							color: colors.border
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 6,
							maxRotation: 0,

							font: {
								family: 'Instrument Sans',
								size: 11
							}
						}
					},

					y: {
						beginAtZero: true,

						grid: {
							color: '#E2E3DC'
						},

						border: {
							display: false
						},

						ticks: {
							color: colors.text,
							maxTicksLimit: 5,

							font: {
								family: 'Instrument Sans',
								size: 11
							}
						}
					}
				}
			}
		};
	}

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
							'#E5E7DF'
						],

						borderWidth: 0,
						hoverOffset: 0
					}
				]
			},

			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: false,
				cutout: '82%',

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

	function activityColor(severity) {
		if (severity === 'critical') return 'bg-danger';
		if (severity === 'warning') return 'bg-warning';

		return 'bg-primary';
	}

	onMount(() => {
		const interval = setInterval(() => {
			invalidateAll();
		}, 5000);

		return () => clearInterval(interval);
	});
</script>

<svelte:head>
	<title>{m.dashboard_overview()} · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="dashboard" />

	<main class="mx-auto max-w-[1600px] pb-12 pt-8">

		<!-- SEITENKOPF -->
		<div class="mb-7 flex flex-wrap items-end justify-between gap-5">

			<div>
				<p class="text-[12px] font-medium text-secondary-text">
					{m.dashboard_analytics()}
				</p>

				<h1 class="mt-2 text-[clamp(1.8rem,3vw,2.6rem)] font-semibold tracking-[-0.045em]">
					{getGreeting()}
				</h1>

				<p class="mt-1.5 text-sm text-secondary-text">
					{m.dashboard_intro()}
				</p>
			</div>

			<div class="flex flex-wrap items-center gap-3">

				<div class="flex items-center gap-3 rounded-md border border-border bg-surface px-4 py-3">

					<span
						class={systemOnline
							? 'h-2 w-2 rounded-full bg-success'
							: 'h-2 w-2 rounded-full bg-inactive'}
					></span>

					<div>
						<p class="text-[12px] font-semibold">
							{systemOnline
								? m.control_status_active()
								: m.control_status_unavailable()}
						</p>

						<p class="mt-1 text-[11px] text-secondary-text">
							{data.statusData?.device_id ?? 'BioBox'}
						</p>
					</div>

				</div>

				<div class="rounded-md border border-border bg-surface px-4 py-3">

					<p class="text-[11px] text-secondary-text">
						{m.dashboard_last_measurement()}
					</p>

					<p class="mt-1 text-[13px] font-medium tabular-nums">
						{formatDateTime(data.sensorData?.measuredAt)}
					</p>

				</div>

			</div>

		</div>

		<!-- HISTORISCHE DATEN -->
		{#if !data.hasRecentData && data.chartHistory?.length > 0}

			<div class="mb-5 flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-muted px-4 py-3">

				<span class="h-2 w-2 rounded-full bg-warning"></span>

				<p class="text-[12px] font-semibold">
					{m.dashboard_history_title()}
				</p>

				<p class="text-[12px] text-secondary-text">
					{m.dashboard_history_hint()}
					{formatDate(data.chartEnd - 86400000)}
					–
					{formatDate(data.chartEnd)}
				</p>

			</div>

		{/if}

		<!-- AKTUELLE WARNUNG -->
		{#if data.latestAlert}

			<div class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-warning/25 bg-warning-light px-4 py-3">

				<div class="flex items-center gap-3">

					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						class="h-5 w-5 shrink-0 text-warning"
						aria-hidden="true"
					>
						<path d="m12 3 10 18H2L12 3Z" />
						<path d="M12 9v5M12 17h.01" />
					</svg>

					<p class="text-[13px]">
						{data.latestAlert.message}
					</p>

				</div>

				<a href="/warnungen" class="text-xs font-semibold text-warning hover:underline">
					{m.alerts_title()} →
				</a>

			</div>

		{/if}

		<!-- MESSWERTE -->
		<div class="mb-3 flex items-center justify-between">

			<h2 class="text-[15px] font-semibold">
				{m.dashboard_readings()}
			</h2>

			<a href="/live-daten" class="text-xs font-medium text-primary hover:underline">
				{m.dashboard_all_readings()} →
			</a>

		</div>

		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">

			{#each cards as card}

				<section class="min-w-0 rounded-lg border border-border bg-surface p-5">

					<div class="flex items-center justify-between gap-3">

						<p class="text-[13px] font-medium text-secondary-text">
							{card.title}
						</p>

						<div
							class="flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
							style={`background-color: ${card.color}15; color: ${card.color}`}
						>

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								class="h-[19px] w-[19px]"
								aria-hidden="true"
							>

								{#if card.key === 'temperature'}

									<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z" />
									<path d="M12 9v8" />

								{:else if card.key === 'humidity'}

									<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z" />
									<path d="M8 15a4 4 0 0 0 4 4" />

								{:else if card.key === 'soilMoisture'}

									<path d="M12 21v-9M12 15C5 15 4 10 4 6c5 0 8 3 8 9Z" />
									<path d="M12 12c0-5 3-8 8-8 0 5-3 8-8 8Z" />

								{:else}

									<circle cx="12" cy="12" r="4" />
									<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />

								{/if}

							</svg>

						</div>

					</div>

					<div class="mt-4 flex flex-wrap items-baseline gap-1.5">

						<span class="text-[34px] font-semibold leading-none tracking-[-0.045em] tabular-nums">
							{formatValue(card.value)}
						</span>

						{#if card.value != null}

							<span class="text-[15px] font-medium text-secondary-text">
								{card.unit}
							</span>

						{/if}

					</div>

					<div class="mt-5 flex min-h-[42px] items-end justify-between gap-3">

						<div class="shrink-0">

							<p class="text-[12px] font-semibold tabular-nums" style={`color: ${card.color}`}>

								{#if card.change > 0}
									↗
								{:else if card.change < 0}
									↘
								{/if}

								{formatChange(card.change, card.changeUnit)}

							</p>

							<p class="mt-1 text-[10px] text-secondary-text">
								{m.dashboard_latest_reading()}
							</p>

						</div>

						{#if getMeasurements(card.key).length > 0}

							<div class="h-[38px] min-w-0 w-[105px]">
								<canvas
									use:chartAction={sparklineConfig(card.key, card.color)}
									role="img"
									aria-label={card.title}
								></canvas>
							</div>

						{/if}

					</div>

				</section>

			{/each}

		</div>

		<!-- ANALYSE -->
		<div class="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">

			<h2 class="text-[15px] font-semibold">
				{m.dashboard_analysis()}
			</h2>

			<p class="text-xs text-secondary-text">
				{formatDate(data.chartEnd - 86400000)}
				–
				{formatDate(data.chartEnd)}
			</p>

		</div>

		<div class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr]">

			<!-- TEMPERATURVERLAUF -->
			<section class="min-w-0 rounded-lg border border-border bg-surface p-5 md:col-span-2 xl:col-span-1">

				<div class="flex flex-wrap items-start justify-between gap-3">

					<div>
						<h3 class="text-[16px] font-semibold">
							{m.dashboard_temperature_trend()}
						</h3>

						<p class="mt-1 text-[12px] text-secondary-text">
							{m.dashboard_temperature_history()}
						</p>
					</div>

					<a
						href="/verlauf?metric=temperature&period=24h"
						class="rounded border border-border px-3 py-2 text-[11px] font-medium hover:bg-surface-muted"
					>
						24h →
					</a>

				</div>

				<div class="mt-5 flex flex-wrap items-baseline gap-2">

					<p class="text-[32px] font-semibold tracking-tight tabular-nums">
						{formatValue(temperatureAverage, '°C')}
					</p>

					<span class="text-xs text-secondary-text">
						{m.dashboard_average()}
					</span>

				</div>

				{#if temperatureRows.length > 0}

					<div class="mt-5 h-[190px] w-full">

						<canvas
							use:chartAction={temperatureConfig(temperatureRows)}
							role="img"
							aria-label={m.dashboard_temperature_chart()}
						></canvas>

					</div>

				{:else}

					<div class="mt-5 flex h-[190px] items-center justify-center text-center text-sm text-secondary-text">
						{m.dashboard_no_temperature_data()}
					</div>

				{/if}

				<div class="mt-5 grid grid-cols-3 divide-x divide-border border-t border-border pt-4">

					<div>
						<p class="text-[11px] text-secondary-text">
							{m.dashboard_minimum()}
						</p>

						<p class="mt-1 text-sm font-semibold tabular-nums">
							{formatValue(temperatureMinimum, '°C')}
						</p>
					</div>

					<div class="pl-4">
						<p class="text-[11px] text-secondary-text">
							{m.dashboard_maximum()}
						</p>

						<p class="mt-1 text-sm font-semibold tabular-nums">
							{formatValue(temperatureMaximum, '°C')}
						</p>
					</div>

					<div class="pl-4">
						<p class="text-[11px] text-secondary-text">
							{m.dashboard_points()}
						</p>

						<p class="mt-1 text-sm font-semibold tabular-nums">
							{temperatureRows.length}
						</p>
					</div>

				</div>

			</section>

			<!-- PFLANZENGESUNDHEIT -->
			<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5">

				<h3 class="text-[16px] font-semibold">
					{m.plant_health()}
				</h3>

				<p class="mt-1 text-[12px] text-secondary-text">
					{m.plant_health_result()}
				</p>

				<div class="flex flex-1 flex-col items-center justify-center py-6">

					<div class="relative h-[150px] w-[150px]">

						<canvas
							use:chartAction={healthConfig(healthScore)}
							role="img"
							aria-label={m.plant_health_score({
								score: formatValue(healthScore)
							})}
						></canvas>

						<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">

							<span class="text-[36px] font-semibold tracking-tight tabular-nums">
								{formatValue(healthScore)}
							</span>

							<span class="mt-1 text-[11px] text-secondary-text">
								/ 100
							</span>

						</div>

					</div>

					{#if data.plantHealth?.health_category}

						<p
							class="mt-4 rounded px-3 py-1 text-xs font-semibold"
							style={`color: ${getHealthColor(healthScore)}; background-color: ${getHealthColor(healthScore)}15`}
						>
							{data.plantHealth.health_category}
						</p>

					{:else}

						<p class="mt-4 text-center text-xs text-secondary-text">
							{m.plant_no_health_rating()}
						</p>

					{/if}

				</div>

				<div class="space-y-3 border-t border-border pt-4">

					<div class="flex items-center justify-between gap-2 text-xs">

						<span class="text-secondary-text">
							{m.plant_coverage()}
						</span>

						<span class="font-semibold tabular-nums">
							{formatValue(data.plantHealth?.canopy_cover_pct, '%')}
						</span>

					</div>

					<div class="flex items-center justify-between gap-2 text-xs">

						<span class="text-secondary-text">
							{m.plant_yellowing()}
						</span>

						<span class="font-semibold tabular-nums">
							{formatValue(data.plantHealth?.yellow_fraction_pct, '%')}
						</span>

					</div>

					<div class="flex items-center justify-between gap-2 text-xs">

						<span class="text-secondary-text">
							{m.plant_health_trend()}
						</span>

						<span class="font-semibold tabular-nums">
							{formatChange(data.plantHealth?.health_trend_24h, '')}
						</span>

					</div>

				</div>

			</section>

			<!-- AKTUELLES PFLANZENBILD -->
			<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-5">

				<h3 class="text-[16px] font-semibold">
					{m.plant_current_image()}
				</h3>

				<p class="mt-1 text-[12px] text-secondary-text">
					{m.plant_latest_image()}
				</p>

				<div class="relative mt-5 min-h-[170px] flex-1 overflow-hidden rounded-md border border-border bg-surface-muted">

					{#if imageAvailable(data.latestImage?.file_path)}

						<img
							src={data.latestImage.file_path}
							alt={m.plant_image_alt()}
							class="absolute inset-0 h-full w-full object-cover"
						/>

					{:else}

						<div class="flex min-h-[190px] flex-col items-center justify-center gap-3 px-4 text-center">

							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="1.3"
								class="h-8 w-8 text-secondary-text"
								aria-hidden="true"
							>
								<rect x="3" y="3" width="18" height="18" rx="2" />
								<circle cx="8" cy="8" r="1.5" />
								<path d="m3 17 6-6 4 4 3-3 5 5" />
							</svg>

							<p class="text-xs text-secondary-text">
								{m.plant_no_image()}
							</p>

						</div>

					{/if}

				</div>

				<div class="mt-4">

					<p class="text-[11px] text-secondary-text">
						{m.plant_capture_time()}
					</p>

					<p class="mt-1 text-xs font-medium tabular-nums">
						{formatDateTime(data.latestImage?.captured_at)}
					</p>

				</div>

				<a
					href="/pflanzenanalyse"
					class="mt-4 flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2.5 text-xs font-semibold text-primary transition-colors hover:bg-accent-light"
				>
					{getImageLinkText()}
					<span>→</span>
				</a>

			</section>

		</div>

		<!-- WEITERE ANALYSEN -->
		<div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">

			<!-- LICHTINTENSITÄT -->
			<section class="min-w-0 rounded-lg border border-border bg-surface p-5">

				<div class="flex items-start justify-between gap-3">

					<div>
						<h3 class="text-[16px] font-semibold">
							{m.dashboard_light_intensity()}
						</h3>

						<p class="mt-1 text-[12px] text-secondary-text">
							{m.dashboard_light_comparison()}
						</p>
					</div>

					<span class="rounded border border-border px-2 py-1 text-[11px] text-secondary-text">
						lux
					</span>

				</div>

				{#if lightRows.length > 0}

					<div class="mt-6 h-[220px] w-full">

						<canvas
							use:chartAction={lightConfig(lightRows)}
							role="img"
							aria-label={m.dashboard_light_intensity()}
						></canvas>

					</div>

				{:else}

					<div class="mt-6 flex h-[220px] items-center justify-center text-center text-sm text-secondary-text">
						{m.dashboard_no_light_readings()}
					</div>

				{/if}

				<div class="mt-4 flex items-center justify-between border-t border-border pt-4">

					<p class="text-xs text-secondary-text">
						{m.dashboard_latest_reading()}
					</p>

					<p class="text-sm font-semibold tabular-nums">
						{formatValue(data.sensorData?.light, 'lux')}
					</p>

				</div>

			</section>

			<!-- SENSORÜBERSICHT -->
			<section class="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">

				<div class="flex items-start justify-between gap-3 px-5 pt-5">

					<div>
						<h3 class="text-[16px] font-semibold">
							{m.dashboard_readings()}
						</h3>

						<p class="mt-1 text-[12px] text-secondary-text">
							{m.dashboard_additional_readings()}
						</p>
					</div>

					<a href="/live-daten" class="text-xs font-medium text-primary hover:underline">
						{m.alerts_all()} →
					</a>

				</div>

				<div class="mt-4 overflow-x-auto">

					<table class="w-full text-left text-[12px]">

						<thead class="border-y border-border bg-surface-muted text-[11px] text-secondary-text">

							<tr>
								<th scope="col" class="px-5 py-3 font-medium">
									{m.dashboard_more_sensors()}
								</th>

								<th scope="col" class="px-5 py-3 text-right font-medium">
									{m.dashboard_current_reading()}
								</th>
							</tr>

						</thead>

						<tbody class="divide-y divide-divider">

							{#each sensorRows as sensor}

								<tr class="hover:bg-surface-muted/50">

									<td class="px-5 py-3 text-secondary-text">
										{sensor.label}
									</td>

									<td class="whitespace-nowrap px-5 py-3 text-right font-semibold tabular-nums">
										{formatValue(sensor.value, sensor.unit)}
									</td>

								</tr>

							{/each}

						</tbody>

					</table>

				</div>

			</section>

			<!-- LETZTE AKTIVITÄTEN -->
			<section class="min-w-0 rounded-lg border border-border bg-surface p-5 lg:col-span-2 xl:col-span-1">

				<div class="flex items-start justify-between gap-3">

					<div>
						<h3 class="text-[16px] font-semibold">
							{getActivityTitle()}
						</h3>

						<p class="mt-1 text-[12px] text-secondary-text">
							{m.alerts_system_messages()}
						</p>
					</div>

					<a href="/warnungen" class="text-xs font-medium text-primary hover:underline">
						{m.alerts_all()} →
					</a>

				</div>

				{#if data.activities?.length > 0}

					<div class="mt-4 divide-y divide-divider">

						{#each data.activities as activity}

							<div class="flex items-start gap-3 py-4">

								<div class="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-surface-muted">

									<span
										class={`h-2 w-2 rounded-full ${activityColor(activity.severity)}`}
									></span>

								</div>

								<div class="min-w-0 flex-1">

									<p class="text-[12px] font-medium leading-5">
										{activity.message}
									</p>

									<p class="mt-1 text-[11px] text-secondary-text">
										{formatDateTime(activity.created_at)}
									</p>

								</div>

								{#if activity.is_resolved}

									<span class="rounded bg-success-light px-2 py-1 text-[10px] font-medium text-success">
										{m.alerts_resolved()}
									</span>

								{/if}

							</div>

						{/each}

					</div>

				{:else}

					<div class="flex min-h-[240px] items-center justify-center px-4 text-center text-xs text-secondary-text">
						{m.alerts_no_messages()}
					</div>

				{/if}

			</section>

		</div>

		<!-- KOMPONENTENSTATUS -->
		<div class="mb-3 mt-8">

			<h2 class="text-[15px] font-semibold">
				{m.dashboard_system_info()}
			</h2>

		</div>

		<section class="rounded-lg border border-border bg-surface p-5">

			<div class="mb-5 flex flex-wrap items-center justify-between gap-3">

				<div>
					<h3 class="text-[16px] font-semibold">
						{m.dashboard_component_status()}
					</h3>

					<p class="mt-1 text-[12px] text-secondary-text">
						{m.dashboard_component_distribution()}
					</p>
				</div>

				<div class="rounded border border-border px-3 py-2 text-xs">

					<span class="text-secondary-text">
						{m.dashboard_mode()}:
					</span>

					<span class="ml-1 font-semibold">
						{data.statusData?.mode ?? m.dashboard_unknown()}
					</span>

				</div>

			</div>

			<div class="grid grid-cols-1 gap-4 sm:grid-cols-3">

				{#each componentRows as component}

					<div class="rounded-md border border-border bg-background p-4">

						<div class="flex items-center justify-between gap-3">

							<p class="text-[13px] font-medium">
								{component.label}
							</p>

							<span
								class={component.value != null && Number(component.value) > 0
									? 'h-2 w-2 rounded-full bg-success'
									: 'h-2 w-2 rounded-full bg-inactive'}
							></span>

						</div>

						<p class="mt-3 text-xl font-semibold tabular-nums">
							{formatValue(component.value, component.unit)}
						</p>

						<p class="mt-2 text-[11px] text-secondary-text">

							{#if component.value == null}
								{m.dashboard_unknown()}
							{:else if Number(component.value) > 0}
								{m.dashboard_active()}
							{:else}
								{m.dashboard_inactive()}
							{/if}

						</p>

					</div>

				{/each}

			</div>

		</section>

		<!-- FOOTER -->
		<div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-[11px] text-secondary-text">

			<p>BioBox</p>

			<p>
				{m.dashboard_refresh()}
			</p>

		</div>

	</main>

</div>