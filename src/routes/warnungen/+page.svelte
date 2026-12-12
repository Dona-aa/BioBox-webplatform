<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { enhance } from '$app/forms';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	let alerts = $derived(data.alerts ?? []);

	let selectedFilter = $state('all');
	let selectedSeverity = $state('all');
	let selectedCategory = $state('all');
	let search = $state('');

	let currentTime = $state(Date.now());
	let lastRefresh = $state(null);
	let updating = $state(false);
	let refreshError = $state(false);

	let acknowledgingId = $state(null);
	let feedback = $state('');
	let feedbackId = $state(null);
	let feedbackError = $state(false);

	// SPRACHEN

	function t(de, en, sq) {
		if (getLocale() === 'en') return en;
		if (getLocale() === 'sq') return sq;
		return de;
	}

	function locale() {
		return t('de-DE', 'en-GB', 'sq-AL');
	}

	// STATISTIK

	let totalCount = $derived(alerts.length);

	let activeCount = $derived(
		alerts.filter(alert => !Number(alert.is_resolved)).length
	);

	let criticalCount = $derived(
		alerts.filter(alert =>
			!Number(alert.is_resolved) &&
			alert.severity === 'critical'
		).length
	);

	let unreadCount = $derived(
		alerts.filter(alert =>
			!Number(alert.is_resolved) &&
			!alert.acknowledged_at
		).length
	);

	let resolvedCount = $derived(
		alerts.filter(alert => Number(alert.is_resolved) === 1).length
	);

	let summary = $derived([
		{
			label: t('Alle Meldungen', 'All alerts', 'Të gjitha njoftimet'),
			value: totalCount,
			icon: 'bell',
			color: 'text-primary',
			background: 'bg-accent-light',
			detail: t('Gespeicherte Meldungen', 'Stored alerts', 'Njoftimet e ruajtura'),
			filter: 'all'
		},
		{
			label: t('Aktive Warnungen', 'Active alerts', 'Paralajmërimet aktive'),
			value: activeCount,
			icon: 'warning',
			color: 'text-[#9A753D]',
			background: 'bg-[#F0E8DA]',
			detail: t('Noch nicht aufgelöst', 'Not yet resolved', 'Ende të pazgjidhura'),
			filter: 'active'
		},
		{
			label: t('Kritische Warnungen', 'Critical alerts', 'Paralajmërimet kritike'),
			value: criticalCount,
			icon: 'shield',
			color: 'text-danger',
			background: 'bg-danger-light',
			detail: t('Benötigen Aufmerksamkeit', 'Require attention', 'Kërkojnë vëmendje'),
			filter: 'critical'
		},
		{
			label: t('Aufgelöst', 'Resolved', 'Të zgjidhura'),
			value: resolvedCount,
			icon: 'check-circle',
			color: 'text-primary',
			background: 'bg-accent-light',
			detail: t('Ursache nicht mehr aktiv', 'Cause no longer active', 'Shkaku nuk është më aktiv'),
			filter: 'resolved'
		}
	]);

	// WARNUNGSTYPEN

	function alertTypeLabel(type) {
		switch (type) {
			case 'air_temperature_low':
				return t('Lufttemperatur zu niedrig', 'Air temperature too low', 'Temperatura e ajrit shumë e ulët');

			case 'air_temperature_high':
				return t('Lufttemperatur zu hoch', 'Air temperature too high', 'Temperatura e ajrit shumë e lartë');

			case 'air_humidity_low':
				return t('Luftfeuchtigkeit zu niedrig', 'Air humidity too low', 'Lagështia e ajrit shumë e ulët');

			case 'air_humidity_high':
				return t('Luftfeuchtigkeit zu hoch', 'Air humidity too high', 'Lagështia e ajrit shumë e lartë');

			case 'soil_moisture_low':
				return t('Bodenfeuchtigkeit zu niedrig', 'Soil moisture too low', 'Lagështia e tokës shumë e ulët');

			case 'soil_moisture_high':
				return t('Bodenfeuchtigkeit zu hoch', 'Soil moisture too high', 'Lagështia e tokës shumë e lartë');

			case 'dli_low':
				return t('Lichtmenge zu niedrig', 'Insufficient light', 'Sasi e pamjaftueshme e dritës');

			case 'dli_high':
				return t('Lichtmenge zu hoch', 'Excessive light', 'Sasi e tepërt e dritës');

			case 'plant_health_low':
				return t('Pflanzengesundheit auffällig', 'Plant health warning', 'Paralajmërim për shëndetin e bimës');

			case 'image_quality_low':
				return t('Bildqualität unzureichend', 'Insufficient image quality', 'Cilësi e pamjaftueshme e imazhit');

			case 'sensor_error':
				return t('Sensorfehler', 'Sensor error', 'Gabim i sensorit');

			case 'device_offline':
				return t('Keine aktuellen Sensordaten', 'No current sensor data', 'Nuk ka të dhëna aktuale');

			case 'software_estop_active':
				return t('Software Not-Aus aktiv', 'Software emergency stop active', 'Ndalimi emergjent i softuerit aktiv');

			case 'hardware_estop_active':
				return t('Hardware-Not-Aus aktiv', 'Hardware emergency stop active', 'Ndalimi emergjent i pajisjes aktiv');

			default:
				return type.replaceAll('_', ' ');
		}
	}

	function alertCategory(type) {
		if (
			type.startsWith('air_') ||
			type.startsWith('soil_') ||
			type.startsWith('dli_')
		) {
			return 'climate';
		}

		if (
			type.startsWith('plant_') ||
			type.startsWith('image_')
		) {
			return 'plant';
		}

		if (type.includes('estop')) {
			return 'safety';
		}

		return 'system';
	}

	function categoryLabel(category) {
		switch (category) {
			case 'climate':
				return t('Klima & Umgebung', 'Climate & environment', 'Klima dhe mjedisi');

			case 'plant':
				return t('Pflanzenanalyse', 'Plant analysis', 'Analiza e bimës');

			case 'safety':
				return t('Sicherheit', 'Safety', 'Siguria');

			default:
				return t('System', 'System', 'Sistemi');
		}
	}

	function alertIcon(type) {
		if (type.startsWith('air_temperature')) return 'temperature';
		if (type.startsWith('air_humidity')) return 'drop';
		if (type.startsWith('soil_moisture')) return 'soil';
		if (type.startsWith('dli_')) return 'sun';
		if (type.startsWith('plant_')) return 'leaf';
		if (type.startsWith('image_')) return 'camera';
		if (type.includes('estop')) return 'lock';
		if (type === 'device_offline') return 'offline';
		if (type === 'sensor_error') return 'sensor';

		return 'warning';
	}

	// PRIORITÄTEN

	function severityLabel(severity) {
		if (severity === 'critical') {
			return t('Kritisch', 'Critical', 'Kritike');
		}

		if (severity === 'warning') {
			return t('Warnung', 'Warning', 'Paralajmërim');
		}

		return t('Information', 'Information', 'Informacion');
	}

	function severityStyle(severity) {
		if (severity === 'critical') {
			return {
				color: 'text-danger',
				background: 'bg-danger-light',
				border: 'border-danger/25'
			};
		}

		if (severity === 'warning') {
			return {
				color: 'text-[#9A753D]',
				background: 'bg-[#F0E8DA]',
				border: 'border-[#DBC9AA]'
			};
		}

		return {
			color: 'text-[#567A88]',
			background: 'bg-[#E3ECEF]',
			border: 'border-[#CFDFE4]'
		};
	}

	// FILTER

	let filters = $derived([
		{
			key: 'all',
			label: t('Alle', 'All', 'Të gjitha'),
			count: totalCount
		},
		{
			key: 'active',
			label: t('Aktiv', 'Active', 'Aktive'),
			count: activeCount
		},
		{
			key: 'unread',
			label: t('Ungelesen', 'Unread', 'Të palexuara'),
			count: unreadCount
		},
		{
			key: 'resolved',
			label: t('Aufgelöst', 'Resolved', 'Të zgjidhura'),
			count: resolvedCount
		}
	]);

	let filteredAlerts = $derived.by(() => {
		return alerts.filter(alert => {
			const resolved = Number(alert.is_resolved) === 1;

			if (selectedFilter === 'active' && resolved) {
				return false;
			}

			if (selectedFilter === 'resolved' && !resolved) {
				return false;
			}

			if (
				selectedFilter === 'unread' &&
				(resolved || alert.acknowledged_at)
			) {
				return false;
			}

			if (
				selectedSeverity !== 'all' &&
				alert.severity !== selectedSeverity
			) {
				return false;
			}

			if (
				selectedCategory !== 'all' &&
				alertCategory(alert.alert_type) !== selectedCategory
			) {
				return false;
			}

			const term = search.trim().toLowerCase();

			if (term) {
				const text = [
					alert.message,
					alertTypeLabel(alert.alert_type),
					categoryLabel(alertCategory(alert.alert_type)),
					severityLabel(alert.severity)
				].join(' ').toLowerCase();

				if (!text.includes(term)) return false;
			}

			return true;
		});
	});

	function selectSummary(filter) {
		search = '';
		selectedCategory = 'all';
		selectedSeverity = 'all';

		if (filter === 'critical') {
			selectedFilter = 'active';
			selectedSeverity = 'critical';
		} else {
			selectedFilter = filter;
		}
	}

	function resetFilters() {
		selectedFilter = 'all';
		selectedSeverity = 'all';
		selectedCategory = 'all';
		search = '';
	}

	let filtersActive = $derived(
		selectedFilter !== 'all' ||
		selectedSeverity !== 'all' ||
		selectedCategory !== 'all' ||
		search.trim() !== ''
	);

	// DATUM UND UHRZEIT

	function formatDate(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		const day = date.toLocaleDateString(locale(), {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		});

		const time = date.toLocaleTimeString(locale(), {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12: false
		});

		return `${day} · ${time}`;
	}

	let refreshAge = $derived(
		lastRefresh === null
			? null
			: Math.max(
				0,
				Math.floor((currentTime - lastRefresh) / 1000)
			)
	);

	let generationError = $derived(
		Boolean(data.generationError) || refreshError
	);

	// AUTOMATISCHE AKTUALISIERUNG

	async function refresh() {
		if (updating || acknowledgingId !== null) return;

		updating = true;

		try {
			await invalidateAll();

			refreshError = false;

			if (!data.generationError) {
				lastRefresh = Date.now();
			}

		} catch (error) {
			refreshError = true;
			console.error(error);

		} finally {
			currentTime = Date.now();
			updating = false;
		}
	}

	onMount(() => {
		if (!data.generationError) {
			lastRefresh = Date.now();
		}

		const clock = setInterval(() => {
			currentTime = Date.now();
		}, 1000);

		const refreshTimer = setInterval(refresh, 5000);

		return () => {
			clearInterval(clock);
			clearInterval(refreshTimer);
		};
	});

	// WARNUNG BESTÄTIGEN

	function acknowledge(alertId) {
		return ({ cancel }) => {
			if (acknowledgingId !== null) {
				cancel();
				return;
			}

			acknowledgingId = alertId;
			feedback = '';
			feedbackId = alertId;
			feedbackError = false;

			return async ({ result, update }) => {
				try {
					await update({
						reset: false,
						invalidateAll: true
					});

					if (result.type === 'success') {
						feedback = t(
							'Warnung wurde bestätigt.',
							'Alert acknowledged.',
							'Paralajmërimi u konfirmua.'
						);
					} else {
						feedbackError = true;

						feedback = t(
							'Warnung konnte nicht bestätigt werden.',
							'Alert could not be acknowledged.',
							'Paralajmërimi nuk mund të konfirmohej.'
						);
					}

				} catch (error) {
					console.error(error);

					feedbackError = true;

					feedback = t(
						'Aktualisierung fehlgeschlagen.',
						'Refresh failed.',
						'Përditësimi dështoi.'
					);

				} finally {
					acknowledgingId = null;
				}
			};
		};
	}
</script>

<!-- ICONS -->

{#snippet icon(name, size = 'h-5 w-5')}
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.6"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={size}
		aria-hidden="true"
	>

		{#if name === 'bell'}

			<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/>
			<path d="M10 21h4"/>

		{:else if name === 'warning'}

			<path d="m12 3 10 18H2L12 3Z"/>
			<path d="M12 9v5M12 17h.01"/>

		{:else if name === 'shield'}

			<path d="m12 3 9 4v5c0 5-5 8-9 10-4-2-9-5-9-10V7l9-4Z"/>
			<path d="M12 8v5M12 16h.01"/>

		{:else if name === 'check-circle'}

			<circle cx="12" cy="12" r="9"/>
			<path d="m8 12 3 3 5-6"/>

		{:else if name === 'check'}

			<path d="m5 12 4 4 10-10"/>

		{:else if name === 'refresh'}

			<path d="M20 11a8 8 0 0 0-14-5L3 9"/>
			<path d="M3 3v6h6"/>
			<path d="M4 13a8 8 0 0 0 14 5l3-3"/>
			<path d="M21 21v-6h-6"/>

		{:else if name === 'temperature'}

			<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z"/>
			<path d="M12 9v8M17 6h3M17 10h3"/>

		{:else if name === 'drop'}

			<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z"/>

		{:else if name === 'soil'}

			<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 18c3-3 6 3 9 0s6 3 9 0"/>

		{:else if name === 'sun'}

			<circle cx="12" cy="12" r="4.5"/>
			<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>

		{:else if name === 'leaf'}

			<path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z"/>
			<path d="M4 21 15 10"/>

		{:else if name === 'camera'}

			<rect x="3" y="6" width="18" height="15" rx="2"/>
			<circle cx="12" cy="13" r="4"/>
			<path d="m8 6 2-3h4l2 3"/>

		{:else if name === 'lock'}

			<rect x="5" y="10" width="14" height="11" rx="2"/>
			<path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>

		{:else if name === 'offline'}

			<path d="m3 3 18 18"/>
			<path d="M3 9a15 15 0 0 1 4-3M10 5a15 15 0 0 1 11 4"/>
			<path d="M6 13a10 10 0 0 1 5-2M16 12l2 1M9 17a5 5 0 0 1 6 0"/>
			<circle cx="12" cy="21" r=".5"/>

		{:else if name === 'sensor'}

			<circle cx="12" cy="12" r="2"/>
			<path d="M7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10"/>
			<path d="M4 4a11 11 0 0 0 0 16M20 4a11 11 0 0 1 0 16"/>

		{:else if name === 'search'}

			<circle cx="10.5" cy="10.5" r="6.5"/>
			<path d="m16 16 5 5"/>

		{:else if name === 'filter'}

			<path d="M4 6h16M7 12h10M10 18h4"/>

		{:else if name === 'clock'}

			<circle cx="12" cy="12" r="9"/>
			<path d="M12 6v6l4 2"/>

		{:else if name === 'info'}

			<circle cx="12" cy="12" r="9"/>
			<path d="M12 11v5M12 8h.01"/>

		{:else if name === 'close'}

			<path d="m6 6 12 12M18 6 6 18"/>

		{:else if name === 'arrow'}

			<path d="M5 12h14m-5-5 5 5-5 5"/>

		{/if}

	</svg>
{/snippet}

<svelte:head>
	<title>{t('Warnungen', 'Alerts', 'Paralajmërimet')} · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="warnungen" />

	<main class="mx-auto max-w-[1600px] pb-10 pt-5">

		<!-- FEHLER BEI WARNUNGSERKENNUNG -->

		{#if generationError}

			<div role="alert" class="mb-4 flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-light px-4 py-3 text-danger">

				{@render icon('warning', 'h-5 w-5 shrink-0')}

				<div>

					<p class="text-[13px] font-semibold">
						{t(
							'Warnungserkennung fehlgeschlagen',
							'Alert detection failed',
							'Zbulimi i paralajmërimeve dështoi'
						)}
					</p>

					<p class="mt-1 text-xs leading-5">
						{t(
							'Die automatische Prüfung konnte nicht abgeschlossen werden. Bereits gespeicherte Meldungen bleiben sichtbar.',
							'The automatic check could not be completed. Previously stored alerts remain visible.',
							'Kontrolli automatik nuk u përfundua. Njoftimet e ruajtura mbeten të dukshme.'
						)}
					</p>

				</div>

			</div>

		{/if}

		<!-- ÜBERSICHT -->

		<section class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">

			{#each summary as card}

				<button
					type="button"
					onclick={() => selectSummary(card.filter)}
					class="group rounded-lg border border-border bg-surface p-5 text-left transition-colors hover:border-primary/50"
				>

					<div class="flex items-start justify-between gap-3">

						<div class={`flex h-11 w-11 items-center justify-center rounded-lg ${card.background} ${card.color}`}>
							{@render icon(card.icon, 'h-6 w-6')}
						</div>

						<span class="text-secondary-text opacity-0 transition-opacity group-hover:opacity-100">
							{@render icon('arrow', 'h-4 w-4')}
						</span>

					</div>

					<p class="mt-4 text-[13px] font-medium text-secondary-text">
						{card.label}
					</p>

					<div class="mt-1 flex items-end gap-3">

						<p class="text-[31px] font-semibold leading-tight tracking-tight tabular-nums">
							{card.value}
						</p>

					</div>

					<p class="mt-2 text-[11px] text-secondary-text">
						{card.detail}
					</p>

				</button>

			{/each}

		</section>

		<!-- KRITISCHE WARNUNGEN -->

		{#if criticalCount > 0}

			<div class="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-danger/25 bg-danger-light px-5 py-4">

				<div class="flex items-center gap-3 text-danger">

					{@render icon('shield', 'h-7 w-7 shrink-0')}

					<div>

						<p class="text-[14px] font-semibold">
							{t(
								`${criticalCount} kritische Meldungen`,
								`${criticalCount} critical alerts`,
								`${criticalCount} paralajmërime kritike`
							)}
						</p>

						<p class="mt-1 text-xs">
							{t(
								'Bitte überprüfe die betroffenen Komponenten.',
								'Please check the affected components.',
								'Kontrollo komponentët e prekur.'
							)}
						</p>

					</div>

				</div>

				<button
					type="button"
					onclick={() => selectSummary('critical')}
					class="flex items-center gap-2 rounded-md border border-danger/30 px-4 py-2 text-xs font-medium text-danger"
				>

					{t('Meldungen anzeigen', 'View alerts', 'Shfaq njoftimet')}

					{@render icon('arrow', 'h-4 w-4')}

				</button>

			</div>

		{/if}

		<!-- WARNUNGSLISTE -->

		<section class="mt-5 min-w-0 rounded-lg border border-border bg-surface">

			<!-- TITEL -->

			<div class="flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-4">

				<div class="flex items-center gap-3">

					<span class="text-primary">
						{@render icon('bell', 'h-7 w-7')}
					</span>

					<div>

						<h2 class="text-lg font-semibold">
							{t('Systemmeldungen', 'System notifications', 'Njoftimet e sistemit')}
						</h2>

						<p class="mt-1 text-[12px] text-secondary-text">
							{t(
								'Aktuelle und historische Warnungen deiner BioBox.',
								'Current and historical alerts from your BioBox.',
								'Paralajmërimet aktuale dhe historike të BioBox.'
							)}
						</p>

					</div>

				</div>

				<div class="flex flex-wrap items-center justify-end gap-3">

					<span class="rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11px] font-medium text-secondary-text">
						{t('Testmodus', 'Test mode', 'Modaliteti testues')}
					</span>

					<div class="flex items-center gap-2 text-[12px]">

						<span class="text-secondary-text">
							{t('Letzte Prüfung', 'Last check', 'Kontrolli i fundit')}:
						</span>

						<span class="font-semibold tabular-nums">
							{formatDate(lastRefresh)}
						</span>

					</div>

					<div class="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2">

						<div class="flex items-center gap-2">

							<span class={`h-2.5 w-2.5 rounded-full ${
								generationError
									? 'bg-danger'
									: 'bg-success'
							}`}></span>

							<span class={`text-[13px] font-semibold ${
								generationError
									? 'text-danger'
									: 'text-secondary-text'
							}`}>

								{generationError
									? t('Prüffehler', 'Check failed', 'Gabim kontrolli')
									: t('Überwachung aktiv', 'Monitoring active', 'Monitorimi aktiv')}

							</span>

						</div>

						<div class="h-5 w-px bg-border"></div>

						<button
							type="button"
							onclick={refresh}
							disabled={updating || acknowledgingId !== null}
							class="flex items-center gap-2 text-[13px] text-secondary-text hover:text-primary disabled:cursor-not-allowed"
						>

							{@render icon(
								'refresh',
								`h-[17px] w-[17px] ${updating ? 'animate-spin' : ''}`
							)}

							{#if updating}

								{t('Aktualisierung...', 'Refreshing...', 'Duke përditësuar...')}

							{:else if generationError}

								{t('Aktualisierung fehlgeschlagen', 'Refresh failed', 'Përditësimi dështoi')}

							{:else if refreshAge === null}

								–

							{:else}

								{t(
									`Aktualisiert vor ${refreshAge} s`,
									`Updated ${refreshAge} s ago`,
									`Përditësuar para ${refreshAge} s`
								)}

							{/if}

						</button>

					</div>

				</div>

				{#if unreadCount > 0}

					<div class="flex items-center gap-2 rounded-md bg-[#F0E8DA] px-3 py-2 text-xs font-medium text-[#9A753D]">

						<span class="h-2 w-2 rounded-full bg-[#B38C52]"></span>

						{t(
							`${unreadCount} unbestätigt`,
							`${unreadCount} unacknowledged`,
							`${unreadCount} të pakonfirmuara`
						)}

					</div>

				{/if}

			</div>

			<!-- STATUSFILTER -->

			<div class="flex flex-wrap items-center justify-between gap-4 px-5 pt-4">

				<div class="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-muted/50 p-1">

					{#each filters as filter}

						<button
							type="button"
							onclick={() => selectedFilter = filter.key}
							aria-pressed={selectedFilter === filter.key}
							class={`flex items-center gap-2 rounded-md px-4 py-2 text-[12px] font-medium transition-colors ${
								selectedFilter === filter.key
									? 'bg-primary text-white'
									: 'text-secondary-text hover:bg-surface'
							}`}
						>

							{filter.label}

							<span class={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
								selectedFilter === filter.key
									? 'bg-white/15 text-white'
									: 'bg-surface-muted text-secondary-text'
							}`}>
								{filter.count}
							</span>

						</button>

					{/each}

				</div>

				<div class="relative min-w-[230px]">

					<span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary-text">
						{@render icon('search', 'h-4 w-4')}
					</span>

					<input
						type="search"
						bind:value={search}
						placeholder={t('Meldungen suchen...', 'Search alerts...', 'Kërko njoftime...')}
						aria-label={t('Meldungen suchen', 'Search alerts', 'Kërko njoftime')}
						class="w-full rounded-md border border-border bg-surface py-2 pl-10 pr-3 text-[12px] outline-none focus:border-primary"
					/>

				</div>

			</div>

			<!-- WEITERE FILTER -->

			<div class="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">

				<span class="text-secondary-text">
					{@render icon('filter', 'h-5 w-5')}
				</span>

				<div class="relative min-w-[175px] max-w-full">
					<select
						bind:value={selectedSeverity}
						aria-label={t('Priorität', 'Priority', 'Prioriteti')}
						class="w-full appearance-none rounded-md border border-border bg-surface py-2 pl-3 pr-9 text-xs" style="background-image: none;"
					>

						<option value="all">
							{t('Alle Prioritäten', 'All priorities', 'Të gjitha prioritetet')}
						</option>

						<option value="critical">
							{t('Kritisch', 'Critical', 'Kritike')}
						</option>

						<option value="warning">
							{t('Warnung', 'Warning', 'Paralajmërim')}
						</option>

						<option value="info">
							{t('Information', 'Information', 'Informacion')}
						</option>

					</select>
					<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-secondary-text">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
					</span>
				</div>

				<div class="relative min-w-[175px] max-w-full">
					<select
						bind:value={selectedCategory}
						aria-label={t('Kategorie', 'Category', 'Kategoria')}
						class="w-full appearance-none rounded-md border border-border bg-surface py-2 pl-3 pr-9 text-xs" style="background-image: none;"
					>

						<option value="all">
							{t('Alle Kategorien', 'All categories', 'Të gjitha kategoritë')}
						</option>

						<option value="climate">
							{categoryLabel('climate')}
						</option>

						<option value="plant">
							{categoryLabel('plant')}
						</option>

						<option value="system">
							{categoryLabel('system')}
						</option>

						<option value="safety">
							{categoryLabel('safety')}
						</option>

					</select>
					<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-secondary-text">
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="h-4 w-4" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
					</span>
				</div>

				{#if filtersActive}

					<button
						type="button"
						onclick={resetFilters}
						class="flex items-center gap-1.5 px-2 py-2 text-xs text-secondary-text hover:text-primary"
					>

						{@render icon('close', 'h-4 w-4')}

						{t('Filter zurücksetzen', 'Reset filters', 'Rivendos filtrat')}

					</button>

				{/if}

				<span class="ml-auto text-[11px] text-secondary-text">

					{t(
						`${filteredAlerts.length} von ${totalCount} Meldungen`,
						`${filteredAlerts.length} of ${totalCount} alerts`,
						`${filteredAlerts.length} nga ${totalCount} njoftime`
					)}

				</span>

			</div>

			<!-- TABELLENKOPF -->

			{#if filteredAlerts.length > 0}

				<div class="hidden grid-cols-[minmax(0,1.6fr)_minmax(120px,.6fr)_minmax(150px,.7fr)_170px] gap-5 border-b border-border bg-surface-muted/40 px-5 py-3 text-[11px] font-medium text-secondary-text lg:grid">

					<span>
						{t('Meldung', 'Alert', 'Njoftimi')}
					</span>

					<span>
						{t('Kategorie', 'Category', 'Kategoria')}
					</span>

					<span>
						{t('Zeitpunkt', 'Time', 'Koha')}
					</span>

					<span>
						{t('Status / Aktion', 'Status / Action', 'Statusi / Veprimi')}
					</span>

				</div>

			{/if}

			<!-- WARNUNGEN -->

			<div class="divide-y divide-border">

				{#each filteredAlerts as alert (alert.id)}

					{@const resolved = Number(alert.is_resolved) === 1}
					{@const style = severityStyle(alert.severity)}

					<article class="px-5 py-5 transition-colors hover:bg-surface-muted/30">

						<div class="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(120px,.6fr)_minmax(150px,.7fr)_170px]">

							<!-- MELDUNG -->

							<div class="flex min-w-0 items-start gap-3">

								<div class={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${
									resolved
										? 'bg-accent-light text-primary'
										: `${style.background} ${style.color}`
								}`}>

									{@render icon(
										resolved
											? 'check-circle'
											: alertIcon(alert.alert_type),
										'h-6 w-6'
									)}

								</div>

								<div class="min-w-0 flex-1">

									<div class="flex flex-wrap items-center gap-2">

										<span class={`rounded-md px-2 py-1 text-[10px] font-semibold ${style.background} ${style.color}`}>
											{severityLabel(alert.severity)}
										</span>

										{#if !resolved && !alert.acknowledged_at}

											<span class="h-2 w-2 rounded-full bg-[#B38C52]"></span>

											<span class="text-[10px] font-medium text-[#9A753D]">
												{t('Neu', 'New', 'E re')}
											</span>

										{/if}

									</div>

									<h3 class="mt-2 text-[14px] font-semibold leading-5">

										{alertTypeLabel(alert.alert_type)}

									</h3>

									<p class="mt-1 break-words text-[12px] leading-5 text-secondary-text">
										{alert.message}
									</p>

								</div>

							</div>

							<!-- KATEGORIE -->

							<div class="flex items-center gap-2 lg:pt-2">

								<span class="rounded-md border border-border bg-surface-muted/50 px-2.5 py-1.5 text-[11px] text-secondary-text">
									{categoryLabel(alertCategory(alert.alert_type))}
								</span>

							</div>

							<!-- ZEITPUNKT -->

							<div class="lg:pt-1">

								<div class="flex items-center gap-2 text-secondary-text">

									{@render icon('clock', 'h-4 w-4 shrink-0')}

									<span class="text-[12px] font-medium tabular-nums">
										{formatDate(alert.created_at)}
									</span>

								</div>

								{#if alert.acknowledged_at}

									<p class="mt-2 text-[10px] text-secondary-text">

										{t('Bestätigt', 'Acknowledged', 'Konfirmuar')}:

										<span class="mt-0.5 block tabular-nums">
											{formatDate(alert.acknowledged_at)}
										</span>

									</p>

								{/if}

								{#if resolved && alert.resolved_at}

									<p class="mt-2 text-[10px] text-primary">

										{t('Aufgelöst', 'Resolved', 'Zgjidhur')}:

										<span class="mt-0.5 block tabular-nums">
											{formatDate(alert.resolved_at)}
										</span>

									</p>

								{/if}

							</div>

							<!-- STATUS UND BESTÄTIGUNG -->

							<div class="flex flex-wrap items-start gap-2 lg:flex-col">

								{#if resolved}

									<span class="inline-flex items-center gap-2 rounded-md bg-accent-light px-3 py-2 text-[11px] font-medium text-primary">

										{@render icon('check-circle', 'h-4 w-4')}

										{t('Aufgelöst', 'Resolved', 'Zgjidhur')}

									</span>

								{:else if alert.acknowledged_at}

									<span class="inline-flex items-center gap-2 rounded-md bg-surface-muted px-3 py-2 text-[11px] font-medium text-secondary-text">

										{@render icon('check', 'h-4 w-4')}

										{t('Bestätigt', 'Acknowledged', 'Konfirmuar')}

									</span>

									<span class="flex items-center gap-1.5 px-1 text-[10px] text-[#9A753D]">

										<span class="h-1.5 w-1.5 rounded-full bg-[#B38C52]"></span>

										{t('Weiterhin aktiv', 'Still active', 'Ende aktive')}

									</span>

								{:else}

									<span class={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-[11px] font-medium ${style.background} ${style.color}`}>

										<span class="h-1.5 w-1.5 rounded-full bg-current"></span>

										{t('Aktiv', 'Active', 'Aktiv')}

									</span>

									<form
										method="POST"
										action="?/acknowledge"
										use:enhance={acknowledge(alert.id)}
										class="lg:w-full"
									>

										<input
											type="hidden"
											name="alertId"
											value={alert.id}
										/>

										<button
											type="submit"
											disabled={acknowledgingId !== null}
											class="flex w-full items-center justify-center gap-2 rounded-md bg-primary px-3 py-2.5 text-[11px] font-medium text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
										>

											{@render icon('check', 'h-4 w-4')}

											{acknowledgingId === alert.id
												? t('Bitte warten...', 'Processing...', 'Duke përpunuar...')
												: t('Bestätigen', 'Acknowledge', 'Konfirmo')}

										</button>

									</form>

								{/if}

							</div>

						</div>

						<!-- RÜCKMELDUNG -->

						{#if feedbackId === alert.id && feedback}

							<div
								role="status"
								class={`mt-3 flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
									feedbackError
										? 'border-danger/30 bg-danger-light text-danger'
										: 'border-border bg-accent-light text-primary'
								}`}
							>

								{@render icon(
									feedbackError ? 'warning' : 'check',
									'h-4 w-4 shrink-0'
								)}

								<span class="flex-1">
									{feedback}
								</span>

								<button
									type="button"
									onclick={() => feedback = ''}
									aria-label={t('Schließen', 'Close', 'Mbyll')}
								>
									{@render icon('close', 'h-4 w-4')}
								</button>

							</div>

						{/if}

					</article>

				{:else}

					<!-- KEINE MELDUNGEN -->

					<div class="flex min-h-[290px] flex-col items-center justify-center px-6 py-12 text-center">

						<div class="flex h-16 w-16 items-center justify-center rounded-full bg-accent-light text-primary">

							{@render icon(
								filtersActive ? 'search' : 'check-circle',
								'h-8 w-8'
							)}

						</div>

						<h3 class="mt-5 text-base font-semibold">

							{filtersActive
								? t(
									'Keine passenden Meldungen',
									'No matching alerts',
									'Nuk ka njoftime që përputhen'
								)
								: t(
									'Keine Meldungen vorhanden',
									'No alerts available',
									'Nuk ka njoftime'
								)}

						</h3>

						<p class="mt-2 max-w-md text-[12px] leading-5 text-secondary-text">

							{filtersActive
								? t(
									'Für die ausgewählten Filter wurden keine Meldungen gefunden.',
									'No alerts were found for the selected filters.',
									'Nuk u gjetën njoftime për filtrat e zgjedhur.'
								)
								: t(
									'Neue Warnungen werden hier automatisch angezeigt.',
									'New alerts will automatically appear here.',
									'Paralajmërimet e reja do të shfaqen automatikisht këtu.'
								)}

						</p>

						{#if filtersActive}

							<button
								type="button"
								onclick={resetFilters}
								class="mt-5 rounded-md border border-border px-4 py-2 text-xs font-medium text-primary hover:bg-accent-light"
							>

								{t('Filter zurücksetzen', 'Reset filters', 'Rivendos filtrat')}

							</button>

						{/if}

					</div>

				{/each}

			</div>

		</section>

		<!-- INFORMATIONEN -->

		<div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">

			<div class="flex items-start gap-3 rounded-lg border border-border bg-surface p-4">

				<span class="text-primary">
					{@render icon('info', 'h-5 w-5')}
				</span>

				<div>

					<h3 class="text-[12px] font-semibold">
						{t('Bestätigt oder aufgelöst?', 'Acknowledged or resolved?', 'Konfirmuar apo zgjidhur?')}
					</h3>

					<p class="mt-1 text-[11px] leading-5 text-secondary-text">
						{t(
							'Eine Bestätigung zeigt, dass du die Warnung zur Kenntnis genommen hast. Eine Warnung wird erst aufgelöst, wenn ihre Ursache nicht mehr besteht.',
							'Acknowledgement indicates that you have seen the alert. An alert is resolved only when its underlying cause no longer exists.',
							'Konfirmimi tregon se e ke parë paralajmërimin. Paralajmërimi zgjidhet vetëm kur shkaku nuk ekziston më.'
						)}
					</p>

				</div>

			</div>

			<div class="flex items-start gap-3 rounded-lg border border-border bg-surface p-4">

				<span class="text-primary">
					{@render icon('refresh', 'h-5 w-5')}
				</span>

				<div>

					<h3 class="text-[12px] font-semibold">
						{t('Automatische Überwachung', 'Automatic monitoring', 'Monitorimi automatik')}
					</h3>

					<p class="mt-1 text-[11px] leading-5 text-secondary-text">
						{t(
							'Im Testmodus werden die verfügbaren Daten alle 5 Sekunden geprüft, solange diese Seite geöffnet ist. Warnungen bleiben in der Datenbank gespeichert.',
							'In test mode, available data is checked every 5 seconds while this page is open. Alerts remain stored in the database.',
							'Në modalitetin testues, të dhënat kontrollohen çdo 5 sekonda ndërsa kjo faqe është e hapur. Paralajmërimet ruhen në bazën e të dhënave.'
						)}
					</p>

				</div>

			</div>

		</div>

	</main>

</div>