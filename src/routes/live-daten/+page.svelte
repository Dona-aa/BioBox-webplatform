<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import * as m from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	let currentTime = $state(Date.now());
	let lastRefresh = $state(Date.now());
	let updating = $state(false);

	let cameraContainer = $state();
	let imageError = $state(false);

	let latest = $derived(data.latest);
	let status = $derived(data.status);
	let camera = $derived(data.camera);

	let refreshAge = $derived(
		Math.max(0, Math.floor((currentTime - lastRefresh) / 1000))
	);

	const dliTarget = null;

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

	// SENSORDEFINITIONEN

	let sensors = $derived([
		{
			key: 'air_temp_c',
			label: m.dashboard_air_temperature(),
			unit: '°C',
			icon: 'temperature',
			color: '#3F704D',
			background: '#DBE9DA',
			range: [20, 28],
			scale: [0, 40],
			healthKeys: ['bme280']
		},
		{
			key: 'air_humidity_pct',
			label: m.dashboard_humidity(),
			unit: '%',
			icon: 'humidity',
			color: '#45858C',
			background: '#DCEBED',
			range: [50, 70],
			scale: [0, 100],
			healthKeys: ['bme280']
		},
		{
			key: 'soil_moisture_pct',
			label: m.dashboard_soil_moisture(),
			unit: '%',
			icon: 'soil',
			color: '#75863E',
			background: '#E6EBD1',
			range: null,
			scale: [0, 100],
			healthKeys: ['soil', 'soil_sensor']
		},
		{
			key: 'soil_temp_c',
			label: m.dashboard_soil_temperature(),
			unit: '°C',
			icon: 'temperature',
			color: '#A56849',
			background: '#F0E2D8',
			range: [18, 25],
			scale: [0, 40],
			healthKeys: ['ds18b20']
		},
		{
			key: 'light_lux',
			label: m.dashboard_light_level(),
			unit: 'lux',
			icon: 'light',
			color: '#BD8B36',
			background: '#F4E8CE',
			range: null,
			scale: null,
			healthKeys: ['veml7700', 'light_sensor']
		},
		{
			key: 'dli_est_mol',
			label: 'DLI',
			unit: m.dashboard_dli_unit(),
			icon: 'leaf',
			color: '#647F64',
			background: '#DFE9DE',
			range: null,
			scale: null,
			healthKeys: ['veml7700', 'light_sensor']
		}
	]);

	// FORMATIERUNG

	function valid(value) {
		return value != null &&
			value !== '' &&
			Number.isFinite(Number(value));
	}

	function formatValue(value, unit = '', digits = 1) {
		if (!valid(value)) return '–';

		const number = Number(value).toLocaleString(locale(), {
			maximumFractionDigits: digits
		});

		return unit ? `${number} ${unit}` : number;
	}

	function formatDateTime(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		const formattedDate = date.toLocaleDateString(locale(), {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});

		const formattedTime = date.toLocaleTimeString(locale(), {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12: false
		});

		return `${formattedDate} · ${formattedTime}`;
	}

	function formatAge(value) {
		if (!value) return '–';

		const seconds = Math.floor(
			(currentTime - new Date(value).getTime()) / 1000
		);

		if (!Number.isFinite(seconds) || seconds < 0) return '–';

		if (seconds < 60) return `${seconds} s`;

		if (seconds < 3600) {
			return `${Math.floor(seconds / 60)} min`;
		}

		if (seconds < 86400) {
			return `${Math.floor(seconds / 3600)} h`;
		}

		return `${Math.floor(seconds / 86400)} d`;
	}

	function isFresh(value, maximumAge) {
		if (!value) return false;

		const age = currentTime - new Date(value).getTime();

		return age >= 0 && age <= maximumAge;
	}

	let isLive = $derived(
		!data.connectionError &&
		isFresh(latest?.measured_at, 120000)
	);

	let statusIsFresh = $derived(
		isFresh(status?.reported_at, 120000)
	);

	let cameraIsFresh = $derived(
		isFresh(camera?.captured_at, 35 * 60000)
	);

	let cameraAvailable = $derived(
		typeof camera?.file_path === 'string' &&
		camera.file_path.startsWith('/uploads/') &&
		!imageError
	);

	$effect(() => {
		camera?.file_path;
		imageError = false;
	});

	// SENSORSTATUS

	function sensorHealth(sensor) {
		let health = latest?.sensor_health;

		if (!isLive || !health) return 'unknown';

		if (typeof health === 'string') {
			try {
				health = JSON.parse(health);
			} catch {
				return 'unknown';
			}
		}

		for (const key of sensor.healthKeys) {
			if (health[key]) return health[key];
		}

		return 'unknown';
	}

	function rangeStatus(sensor) {
		const value = latest?.[sensor.key];
		const health = sensorHealth(sensor);

		if (!isLive || !valid(value)) return 'unknown';
		if (health !== 'ok') return 'unknown';
		if (!sensor.range) return 'undefined';

		if (Number(value) < sensor.range[0]) return 'low';
		if (Number(value) > sensor.range[1]) return 'high';

		return 'optimal';
	}

	function rangeLabel(sensor) {
		const result = rangeStatus(sensor);

		if (result === 'optimal') {
			return translate(
				'Im Zielbereich',
				'Within range',
				'Brenda intervalit'
			);
		}

		if (result === 'low') {
			return translate(
				'Zu niedrig',
				'Too low',
				'Shumë e ulët'
			);
		}

		if (result === 'high') {
			return translate(
				'Zu hoch',
				'Too high',
				'Shumë e lartë'
			);
		}

		if (result === 'undefined') {
			return translate(
				'Kein Zielbereich',
				'No target range',
				'Pa interval të synuar'
			);
		}

		return translate(
			'Nicht bewertbar',
			'Not evaluated',
			'Pa vlerësim'
		);
	}

	function rangeColor(sensor) {
		const result = rangeStatus(sensor);

		if (result === 'optimal') return '#4A773E';

		if (result === 'low' || result === 'high') {
			return '#BD8B36';
		}

		return '#92988F';
	}

	function position(value, scale) {
		if (!valid(value) || !scale) return 0;

		return Math.max(
			0,
			Math.min(
				100,
				(Number(value) - scale[0]) /
				(scale[1] - scale[0]) * 100
			)
		);
	}

	// AKTOREN

	let actuators = $derived([
		{
			label: translate('Beleuchtung', 'Lighting', 'Ndriçimi'),
			icon: 'light',
			color: '#BD8B36',
			background: '#F4E8CE',
			value: status?.led_duty_pct
		},
		{
			label: translate('Lüftung', 'Ventilation', 'Ventilimi'),
			icon: 'fan',
			color: '#45858C',
			background: '#DCEBED',
			value: status?.fan_duty_pct
		},
		{
			label: translate('Heizung', 'Heating', 'Ngrohja'),
			icon: 'temperature',
			color: '#A56849',
			background: '#F0E2D8',
			value: status?.heater_duty_pct
		}
	]);

	let resources = $derived([
		{
			label: translate(
				'Wasserversorgung',
				'Water supply',
				'Furnizimi me ujë'
			),
			icon: 'humidity',
			color: '#45858C',
			background: '#DCEBED',
			duration: status?.pump_water_ms
		},
		{
			label: translate(
				'Nährstoffversorgung',
				'Nutrient supply',
				'Furnizimi me lëndë ushqyese'
			),
			icon: 'flask',
			color: '#75863E',
			background: '#E6EBD1',
			duration: status?.pump_nutrient_ms
		}
	]);

	// WACHSTUMSBEDINGUNGEN

	let climateSensors = $derived(
		sensors.filter(sensor =>
			['air_temp_c', 'air_humidity_pct'].includes(sensor.key)
		)
	);

	let climateStatus = $derived.by(() => {
		const results = climateSensors.map(rangeStatus);

		if (results.includes('unknown')) return 'unknown';

		if (results.every(result => result === 'optimal')) {
			return 'optimal';
		}

		return 'warning';
	});

	let dliProgress = $derived(
		dliTarget && valid(latest?.dli_est_mol)
			? Math.max(
				0,
				Math.min(
					100,
					Number(latest.dli_est_mol) / dliTarget * 100
				)
			)
			: null
	);

	// KAMERA

	async function openFullscreen() {
		if (!cameraContainer) return;

		try {
			if (document.fullscreenElement) {
				await document.exitFullscreen();
			} else {
				await cameraContainer.requestFullscreen();
			}
		} catch (error) {
			console.error(error);
		}
	}

	// AKTUALISIERUNG

	async function updateData() {
		if (updating) return;

		updating = true;

		try {
			await invalidateAll();

			if (!data.connectionError) {
				lastRefresh = Date.now();
			}

		} catch (error) {
			console.error('Aktualisierung fehlgeschlagen:', error);
		} finally {
			currentTime = Date.now();
			updating = false;
		}
	}

	onMount(() => {
		const clock = setInterval(() => {
			currentTime = Date.now();
		}, 1000);

		const refresh = setInterval(() => {
			updateData();
		}, 5000);

		return () => {
			clearInterval(clock);
			clearInterval(refresh);
		};
	});
</script>

<!-- ICONS -->

{#snippet icon(name, size = 'h-5 w-5')}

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

		{#if name === 'temperature'}

			<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z"/>
			<path d="M12 9v8"/>

		{:else if name === 'humidity'}

			<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z"/>

		{:else if name === 'soil'}

			<path d="m12 3 9 5-9 5-9-5 9-5Z"/>
			<path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>

		{:else if name === 'light'}

			<circle cx="12" cy="12" r="4"/>
			<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>

		{:else if name === 'leaf'}

			<path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z"/>
			<path d="M4 21 15 10"/>

		{:else if name === 'camera'}

			<path d="M4 6h4l2-3h4l2 3h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/>
			<circle cx="12" cy="13" r="4"/>

		{:else if name === 'fullscreen'}

			<path d="M9 3H3v6M15 3h6v6M21 15v6h-6M3 15v6h6"/>

		{:else if name === 'download'}

			<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>

		{:else if name === 'refresh'}

			<path d="M20 11a8 8 0 0 0-14-5L3 9"/>
			<path d="M3 3v6h6"/>
			<path d="M4 13a8 8 0 0 0 14 5l3-3"/>
			<path d="M21 21v-6h-6"/>

		{:else if name === 'fan'}

			<circle cx="12" cy="12" r="2"/>
			<path d="M12 10C5 10 5 3 9 3c4 0 5 4 3 7Z"/>
			<path d="M14 12c0-7 7-7 7-3 0 4-4 5-7 3Z"/>
			<path d="M12 14c7 0 7 7 3 7-4 0-5-4-3-7Z"/>
			<path d="M10 12c0 7-7 7-7 3 0-4 4-5 7-3Z"/>

		{:else if name === 'flask'}

			<path d="M9 3h6M10 3v7L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3"/>
			<path d="M7 15h10"/>

		{:else if name === 'cube'}

			<path d="m12 2 10 6-10 6L2 8l10-6Z"/>
			<path d="M2 8v8l10 6 10-6V8M12 14v8"/>

		{:else if name === 'clock'}

			<circle cx="12" cy="12" r="9"/>
			<path d="M12 6v6l4 2"/>

		{:else if name === 'info'}

			<circle cx="12" cy="12" r="9"/>
			<path d="M12 11v5M12 8h.01"/>

		{:else if name === 'arrow'}

			<path d="M4 12h16m-6-6 6 6-6 6"/>

		{:else if name === 'check'}

			<path d="m5 12 4 4 10-10"/>

		{/if}

	</svg>

{/snippet}

<!-- MESSWERTANZEIGE -->

{#snippet rangeBar(sensor)}

	{@const value = latest?.[sensor.key]}

	{#if sensor.scale}

		<div class="relative h-2 w-full rounded-full bg-surface-muted">

			{#if sensor.range}

				<div
					class="absolute top-0 h-full rounded-full bg-[#BDD0B1]"
					style={`left: ${position(sensor.range[0], sensor.scale)}%; width: ${
						position(sensor.range[1], sensor.scale) -
						position(sensor.range[0], sensor.scale)
					}%`}
				></div>

			{:else if valid(value)}

				<div
					class="h-full rounded-full"
					style={`width: ${position(value, sensor.scale)}%; background-color: ${sensor.color}80`}
				></div>

			{/if}

			{#if valid(value)}

				<div
					class="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface"
					style={`left: ${position(value, sensor.scale)}%; background-color: ${
						isLive ? sensor.color : '#92988F'
					}`}
				></div>

			{/if}

		</div>

		<div class="mt-1.5 flex justify-between text-[10px] text-secondary-text">
			<span>{sensor.scale[0]}{sensor.unit}</span>
			<span>{sensor.scale[1]}{sensor.unit}</span>
		</div>

	{/if}

{/snippet}

<svelte:head>
	<title>{m.header_live_data()} · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="live-daten" />

	<main class="mx-auto max-w-[1600px] pb-6 pt-5">

		<!-- SEITENKOPF -->

		<div class="mb-6 flex flex-wrap items-center justify-between gap-4">

			<div>

				<h1 class="text-[28px] font-semibold leading-tight tracking-[-0.04em]">
					{m.header_live_data()}
				</h1>

				<p class="mt-1 text-[13px] text-secondary-text">

					{translate(
						'Aktuelle Umweltbedingungen und Versorgung deiner Pflanze.',
						'Current environmental conditions and plant resources.',
						'Kushtet aktuale mjedisore dhe furnizimi i bimës.'
					)}

				</p>

			</div>
			

			<!-- STATUS UND AKTUALISIERUNG -->

			<div class="flex flex-wrap items-center gap-4">

				<!-- LETZTE MESSUNG -->

				<div class="flex items-center gap-2 text-[12px]">

					<span class="text-secondary-text">
						{m.dashboard_last_measurement()}:
					</span>

					<span class="font-medium tabular-nums text-primary-text">
						{formatDateTime(latest?.measured_at)}
					</span>

				</div>

				<div class="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5">

					<div class="flex items-center gap-2">

						<span class={`h-2.5 w-2.5 rounded-full ${
							isLive
								? 'bg-success'
								: data.connectionError
									? 'bg-danger'
									: 'bg-inactive'
						}`}></span>

						<span class={`text-[13px] font-semibold ${
							isLive ? 'text-success' : 'text-secondary-text'
						}`}>

							{isLive
								? 'Live'
								: 'Offline'}

						</span>

					</div>

					<div class="h-5 w-px bg-border"></div>

					<button
						type="button"
						onclick={updateData}
						disabled={updating}
						class="flex items-center gap-2 text-[13px] text-secondary-text transition-colors hover:text-primary"
						title={translate(
							'Jetzt aktualisieren',
							'Refresh now',
							'Përditëso tani'
						)}
					>

						{@render icon(
							'refresh',
							`h-[17px] w-[17px] ${
								updating ? 'animate-spin' : ''
							}`
						)}

						<span class="whitespace-nowrap">

							{updating
								? translate(
									'Aktualisierung...',
									'Refreshing...',
									'Duke përditësuar...'
								)
								: data.connectionError
									? translate(
										'Aktualisierung fehlgeschlagen',
										'Refresh failed',
										'Përditësimi dështoi'
									)
									: translate(
										`Aktualisiert vor ${refreshAge} s`,
										`Updated ${refreshAge}s ago`,
										`Përditësuar para ${refreshAge} s`
									)}

						</span>

					</button>

				</div>

				

			</div>

		</div>

		<!-- HINWEIS -->

		{#if !isLive}

			<div class="mb-4 flex items-center gap-2 rounded-md border border-warning/20 bg-warning-light px-4 py-3">

				<span class="shrink-0 text-warning">
					{@render icon('info')}
				</span>

				<p class="text-xs text-secondary-text">

					{latest
						? translate(
							'Keine aktuellen Live-Daten. Die zuletzt verfügbaren Messwerte werden angezeigt.',
							'No current live data. The latest available readings are displayed.',
							'Pa të dhëna aktuale live. Shfaqen matjet e fundit.'
						)
						: translate(
							'Derzeit sind keine Sensordaten verfügbar.',
							'No sensor readings are currently available.',
							'Aktualisht nuk ka matje të sensorëve.'
						)}

				</p>

			</div>

		{/if}

		<!-- KAMERA UND SENSORWERTE -->

		<div class="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">

			<!-- KAMERA -->

			<section class="min-w-0 overflow-hidden rounded-lg border border-border bg-surface">

				<div class="flex flex-wrap items-center justify-between gap-3 px-5 py-4">

					<div class="flex items-center gap-3">

						<span class="text-primary">
							{@render icon('camera', 'h-6 w-6')}
						</span>

						<h2 class="text-lg font-semibold tracking-tight">
							{translate('Kamera', 'Camera', 'Kamera')}
						</h2>

						<span class={`h-2 w-2 rounded-full ${
							cameraAvailable && cameraIsFresh
								? 'bg-success'
								: 'bg-inactive'
						}`}></span>

					</div>

					<div class="flex items-center gap-2">

						{#if cameraAvailable}

							<a
								href={camera.file_path}
								download={camera.file_name || 'BioBox.jpg'}
								class="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-medium text-primary hover:bg-accent-light"
							>

								{@render icon('download', 'h-4 w-4')}

								{translate('Speichern', 'Save', 'Ruaj')}

							</a>

						{/if}

						<button
							type="button"
							onclick={openFullscreen}
							disabled={!cameraAvailable}
							aria-label={translate(
								'Vollbild',
								'Fullscreen',
								'Ekran i plotë'
							)}
							class="rounded-md border border-border p-2 text-primary hover:bg-accent-light disabled:opacity-40"
						>

							{@render icon('fullscreen', 'h-4 w-4')}

						</button>

					</div>

				</div>

				<div class="px-3 pb-3">

					<div
						bind:this={cameraContainer}
						class="relative flex aspect-[16/10] items-center justify-center overflow-hidden rounded-md bg-surface-muted"
					>

						{#if cameraAvailable}

							<img
								src={camera.file_path}
								alt={translate(
									'Aktuelles Kamerabild der BioBox',
									'Latest BioBox camera image',
									'Fotografia e fundit e BioBox'
								)}
								onerror={() => imageError = true}
								class="absolute inset-0 h-full w-full object-contain"
							/>

							<div class="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-black/65 px-4 py-3 text-xs text-white">

								<div class="flex items-center gap-2">

									<span class={`h-2 w-2 rounded-full ${
										cameraIsFresh
											? 'bg-green-400'
											: 'bg-amber-400'
									}`}></span>

									{cameraIsFresh
										? translate(
											'Aktuelle Aufnahme',
											'Recent capture',
											'Fotografi aktuale'
										)
										: translate(
											'Ältere Aufnahme',
											'Older capture',
											'Fotografi e mëparshme'
										)}

								</div>

								<span class="tabular-nums">

									{formatDateTime(camera.captured_at)}

								</span>

							</div>

						{:else}

							<div class="flex flex-col items-center gap-3 p-8 text-center">

								<span class="text-secondary-text">

									{@render icon('camera', 'h-12 w-12')}

								</span>

								<p class="text-sm font-semibold">

									{translate(
										'Kein Kamerabild verfügbar',
										'No camera image available',
										'Nuk ka fotografi nga kamera'
									)}

								</p>

								<p class="max-w-[280px] text-xs leading-relaxed text-secondary-text">

									{translate(
										'Neue Aufnahmen werden hier automatisch angezeigt.',
										'New captures will appear here automatically.',
										'Fotografitë e reja do të shfaqen automatikisht këtu.'
									)}

								</p>

							</div>

						{/if}

					</div>

				</div>

				<div class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-xs text-secondary-text">

					<div class="flex items-center gap-2">

						{@render icon('clock', 'h-4 w-4')}

						{translate(
							'Letzte Aufnahme',
							'Last capture',
							'Fotografia e fundit'
						)}:

						<span class="font-medium text-primary-text">

							{camera?.captured_at
								? formatAge(camera.captured_at)
								: '–'}

						</span>

					</div>

					<span>

						{translate(
							'Automatische Aufnahme · geplant alle 30 min',
							'Automatic capture · planned every 30 min',
							'Fotografi automatike · planifikuar çdo 30 min'
						)}

					</span>

				</div>

			</section>

			<!-- SENSORWERTE -->

			<section class="min-w-0 rounded-lg border border-border bg-surface p-5">

				<div class="mb-4 flex items-center justify-between gap-3">

					<div class="flex items-center gap-3">

						<span class="text-primary">

							{@render icon('soil', 'h-6 w-6')}

						</span>

						<h2 class="text-lg font-semibold tracking-tight">

							{translate(
								'Aktuelle Sensorwerte',
								'Current sensor readings',
								'Matjet aktuale të sensorëve'
							)}

						</h2>

					</div>

					<a
						href="/verlauf"
						class="flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
					>

						{m.header_history()}

						{@render icon('arrow', 'h-4 w-4')}

					</a>

				</div>

				<div class="divide-y divide-divider">

					{#each sensors as sensor}

						<div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 first:pt-1">

							<div class="flex min-w-0 items-center gap-3">

								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md"
									style={`background-color: ${sensor.background}; color: ${sensor.color}`}
								>

									{@render icon(sensor.icon, 'h-6 w-6')}

								</div>

								<div class="min-w-0">

									<p class="text-[13px] font-semibold">

										{sensor.label}

									</p>

									<p
										class="mt-0.5 text-[11px]"
										style={`color: ${rangeColor(sensor)}`}
									>

										{rangeLabel(sensor)}

									</p>

								</div>

							</div>

							<div class="text-right">

								<p class="whitespace-nowrap text-[19px] font-semibold tracking-tight tabular-nums">

									{formatValue(
										latest?.[sensor.key],
										sensor.unit,
										sensor.key === 'light_lux' ? 0 : 1
									)}

								</p>

								{#if sensor.range}

									<p class="mt-0.5 text-[10px] text-secondary-text">

										{translate('Ziel', 'Target', 'Synimi')}:

										{sensor.range[0]}–{sensor.range[1]}
										{sensor.unit}

									</p>

								{/if}

							</div>

							{#if sensor.scale}

								<div class="col-span-2 pl-[52px]">

									{@render rangeBar(sensor)}

								</div>

							{/if}

							{#if isLive && ['fault', 'stale', 'uncalibrated'].includes(sensorHealth(sensor))}

								<p class="col-span-2 pl-[52px] text-[11px] text-warning">

									{translate(
										'Sensorstatus prüfen',
										'Check sensor status',
										'Kontrollo gjendjen e sensorit'
									)}: {sensorHealth(sensor)}

								</p>

							{/if}

						</div>

					{/each}

				</div>

			</section>

		</div>

		<!-- AKTORENSTATUS -->

		<section class="mt-4 rounded-lg border border-border bg-surface p-5">

			<div class="mb-4 flex flex-wrap items-center justify-between gap-3">

				<div class="flex items-center gap-3">

					<span class="text-primary">

						{@render icon('cube', 'h-6 w-6')}

					</span>

					<h2 class="text-lg font-semibold tracking-tight">

						{translate(
							'Aktorenstatus',
							'Actuator status',
							'Gjendja e aktuatorëve'
						)}

					</h2>

				</div>

				<span class="text-xs text-secondary-text">

					{formatDateTime(status?.reported_at)}

				</span>

			</div>

			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">

				{#each actuators as actuator}

					<div class="rounded-lg border border-border p-4">

						<div class="flex items-center gap-3">

							<div
								class="flex h-11 w-11 shrink-0 items-center justify-center rounded-md"
								style={`background-color: ${actuator.background}; color: ${actuator.color}`}
							>

								{@render icon(actuator.icon, 'h-6 w-6')}

							</div>

							<div>

								<p class="text-sm font-semibold">

									{actuator.label}

								</p>

								<div class="mt-1 flex items-center gap-2 text-xs">

									<span class={`h-2 w-2 rounded-full ${
										statusIsFresh &&
										valid(actuator.value) &&
										actuator.value > 0
											? 'bg-success'
											: 'bg-inactive'
									}`}></span>

									<span class="text-secondary-text">

										{!statusIsFresh || !valid(actuator.value)
											? translate(
												'Unbekannt',
												'Unknown',
												'E panjohur'
											)
											: actuator.value > 0
												? translate(
													'Aktiv',
													'Active',
													'Aktiv'
												)
												: translate(
													'Inaktiv',
													'Inactive',
													'Joaktiv'
												)}

									</span>

								</div>

							</div>

						</div>

						<div class="mt-4 flex items-center justify-between gap-3">

							<div class="h-2 flex-1 overflow-hidden rounded-full bg-surface-muted">

								{#if statusIsFresh && valid(actuator.value)}

									<div
										class="h-full rounded-full transition-all"
										style={`width: ${Math.max(
											0,
											Math.min(100, actuator.value)
										)}%; background-color: ${actuator.color}`}
									></div>

								{/if}

							</div>

							<span class="text-sm font-semibold tabular-nums">

								{statusIsFresh
									? formatValue(actuator.value, '%', 0)
									: '–'}

							</span>

						</div>

					</div>

				{/each}

				<!-- BEWÄSSERUNG -->

				<div class="rounded-lg border border-border p-4">

					<div class="flex items-center gap-3">

						<div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-humidity-light text-humidity">

							{@render icon('humidity', 'h-6 w-6')}

						</div>

						<div>

							<p class="text-sm font-semibold">

								{translate(
									'Bewässerung',
									'Irrigation',
									'Ujitja'
								)}

							</p>

							<p class="mt-1 text-xs text-secondary-text">

								{translate(
									'Pumpenlaufzeit',
									'Pump duration',
									'Kohëzgjatja e pompës'
								)}

							</p>

						</div>

					</div>

					<p class="mt-4 text-sm font-semibold tabular-nums">

						{valid(status?.pump_water_ms)
							? formatValue(
								Number(status.pump_water_ms) / 1000,
								's'
							)
							: '–'}

					</p>

					<p class="mt-1 text-[10px] text-secondary-text">

						{translate(
							'Zuletzt gemeldeter Wert',
							'Last reported value',
							'Vlera e fundit e raportuar'
						)}

					</p>

				</div>

			</div>

		</section>

		<!-- WACHSTUMSBEDINGUNGEN -->

		<section class="mt-4 rounded-lg border border-border bg-surface p-5">

			<div class="mb-5 flex items-center gap-3">

				<span class="text-primary">

					{@render icon('leaf', 'h-6 w-6')}

				</span>

				<div>

					<h2 class="text-lg font-semibold tracking-tight">

						{translate(
							'Wachstumsbedingungen',
							'Growing conditions',
							'Kushtet e rritjes'
						)}

					</h2>

					<p class="mt-1 text-xs text-secondary-text">

						{translate(
							'Licht, Wasser, Nährstoffe und Pflanzenklima.',
							'Light, water, nutrients and plant climate.',
							'Drita, uji, lëndët ushqyese dhe klima e bimës.'
						)}

					</p>

				</div>

			</div>

			<div class="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">

				<!-- LICHTVERSORGUNG -->

				<div class="min-w-0 xl:border-r xl:border-border xl:pr-5">

					<div class="flex items-center gap-2">

						<span class="text-light">

							{@render icon('light')}

						</span>

						<h3 class="text-sm font-semibold">

							{translate(
								'Lichtversorgung',
								'Light supply',
								'Furnizimi me dritë'
							)}

						</h3>

					</div>

					<!-- DLI HALBKREIS -->

					<div class="relative mx-auto mt-5 max-w-[220px]">

						<svg
							viewBox="0 0 220 125"
							class="w-full"
							role="img"
							aria-label="DLI"
						>

							<path
								d="M20 110 A90 90 0 0 1 200 110"
								fill="none"
								stroke="#E1E5DC"
								stroke-width="15"
								stroke-linecap="round"
							/>

							{#if dliProgress !== null}

								<path
									d="M20 110 A90 90 0 0 1 200 110"
									fill="none"
									stroke="#758F52"
									stroke-width="15"
									stroke-linecap="round"
									pathLength="100"
									stroke-dasharray={`${dliProgress} 100`}
								/>

							{/if}

						</svg>

						<div class="absolute inset-x-0 bottom-2 text-center">

							<p class="text-[30px] font-semibold leading-tight tracking-tight tabular-nums">

								{formatValue(latest?.dli_est_mol)}

							</p>

							<p class="mt-1 text-xs text-secondary-text">

								{m.dashboard_dli_unit()}

							</p>

							{#if dliProgress !== null}

								<p class="mt-1 text-xs font-medium text-primary">

									{formatValue(dliProgress, '%', 0)}

								</p>

							{/if}

						</div>

					</div>

					<div class="mt-3 text-center">

						<p class="text-xs font-medium">

							{translate(
								'Letzter DLI-Messwert',
								'Latest DLI reading',
								'Matja e fundit DLI'
							)}

						</p>

						<p class="mt-1 text-[11px] text-secondary-text">

							{dliTarget
								? `${translate(
									'Tagesziel',
									'Daily target',
									'Synimi ditor'
								)}: ${dliTarget}`
								: translate(
									'Tagesziel noch nicht festgelegt',
									'Daily target not yet configured',
									'Synimi ditor nuk është përcaktuar'
								)}

						</p>

					</div>

				</div>

				<!-- WASSER UND NÄHRSTOFFE -->

				{#each resources as resource}

					<div class="min-w-0 xl:border-r xl:border-border xl:pr-5">

						<div class="flex items-center gap-2">

							<span style={`color: ${resource.color}`}>

								{@render icon(resource.icon)}

							</span>

							<h3 class="text-sm font-semibold">

								{resource.label}

							</h3>

						</div>

						<div class="mt-5 flex flex-col items-center">

							<p class="text-[28px] font-semibold tracking-tight tabular-nums">

								– <span class="text-base font-medium text-secondary-text">ml</span>

							</p>

							<p class="mt-1 text-xs text-secondary-text">

								{translate(
									'Menge nicht verfügbar',
									'Volume unavailable',
									'Sasia nuk është e disponueshme'
								)}

							</p>

							<div class="relative mt-4 h-[72px] w-full max-w-[200px] overflow-hidden rounded-md border border-border bg-surface-muted/50">

								<div class="absolute inset-0 flex items-center justify-center">

									<span style={`color: ${resource.color}`}>

										{@render icon(resource.icon, 'h-8 w-8')}

									</span>

								</div>

								<div class="absolute inset-x-0 bottom-0 h-3 border-t border-border bg-surface-muted"></div>

							</div>

						</div>

						<div class="mt-4 text-center">

							<p class="text-xs text-secondary-text">

								{translate(
									'Gemeldete Pumpenlaufzeit',
									'Reported pump duration',
									'Kohëzgjatja e raportuar'
								)}

							</p>

							<p class="mt-1 text-sm font-semibold tabular-nums">

								{valid(resource.duration)
									? formatValue(
										Number(resource.duration) / 1000,
										's'
									)
									: '–'}

							</p>

							<p class="mt-2 text-[11px] text-secondary-text">

								{translate(
									'Pumpenkalibrierung erforderlich',
									'Pump calibration required',
									'Nevojitet kalibrimi i pompës'
								)}

							</p>

						</div>

					</div>

				{/each}

				<!-- PFLANZENKLIMA -->

				<div class="min-w-0">

					<div class="flex items-center gap-2">

						<span class="text-primary">

							{@render icon('leaf')}

						</span>

						<h3 class="text-sm font-semibold">

							{translate(
								'Pflanzenklima',
								'Plant climate',
								'Klima e bimës'
							)}

						</h3>

					</div>

					<div class="mt-5 space-y-3">

						{#each climateSensors as sensor}

							<div class="rounded-md border border-border p-3">

								<div class="flex items-center justify-between gap-2">

									<div class="flex items-center gap-2">

										<span style={`color: ${sensor.color}`}>

											{@render icon(sensor.icon)}

										</span>

										<span class="text-[11px] font-medium">

											{sensor.label}

										</span>

									</div>

									<p class="whitespace-nowrap text-lg font-semibold tabular-nums">

										{formatValue(
											latest?.[sensor.key],
											sensor.unit
										)}

									</p>

								</div>

								<div class="mt-3">

									{@render rangeBar(sensor)}

								</div>

								<p class="mt-1 text-[10px] text-secondary-text">

									{translate(
										'Zielbereich',
										'Target range',
										'Intervali i synuar'
									)}:

									{sensor.range[0]}–{sensor.range[1]}
									{sensor.unit}

								</p>

							</div>

						{/each}

					</div>

					<div class={`mt-3 flex items-center gap-2 rounded-md px-3 py-3 text-xs font-medium ${
						climateStatus === 'optimal'
							? 'bg-success-light text-success'
							: climateStatus === 'warning'
								? 'bg-warning-light text-warning'
								: 'bg-surface-muted text-secondary-text'
					}`}>

						{@render icon(
							climateStatus === 'optimal' ? 'check' : 'info',
							'h-4 w-4 shrink-0'
						)}

						{climateStatus === 'optimal'
							? translate(
								'Luftklima im Zielbereich',
								'Air climate within target range',
								'Klima brenda intervalit'
							)
							: climateStatus === 'warning'
								? translate(
									'Abweichung vom Zielbereich',
									'Outside target range',
									'Jashtë intervalit'
								)
								: translate(
									'Klima derzeit nicht bewertbar',
									'Climate currently not evaluated',
									'Klima aktualisht nuk mund të vlerësohet'
								)}

					</div>

				</div>

			</div>

			<div class="mt-5 flex items-start gap-2 border-t border-border pt-4 text-[11px] leading-relaxed text-secondary-text">

				<span class="shrink-0">

					{@render icon('info', 'h-4 w-4')}

				</span>

				<p>

					{translate(
						'Die Zielbereiche sind vorläufig. Die tatsächliche Wasser- und Nährstoffaufnahme der Pflanze wird nicht direkt gemessen.',
						'Target ranges are provisional. Actual water and nutrient uptake by the plant is not directly measured.',
						'Intervalet e synuara janë paraprake. Përthithja e ujit dhe lëndëve ushqyese nga bima nuk matet drejtpërdrejt.'
					)}

				</p>

			</div>

		</section>

	</main>

</div>