<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	let selectedId = $state(null);
	let refreshing = $state(false);
	let refreshError = $state(false);
	let lastRefresh = $state(Date.now());
	let secondsSinceRefresh = $state(0);
	let expandedImage = $state(false);

	let activeChart = $state(null);
	let chartPeriod = $state(0);
	let detailedScale = $state(false);
	let growthMetric = $state('plant_pixels');
	let hiddenSeries = $state([]);
	let hoveredId = $state(null);

	let history = $derived(data.history ?? []);
	let latest = $derived(data.analysis);

	let analysis = $derived(
		history.find(row => row.image_id === selectedId) ?? latest
	);

	let selectedIndex = $derived(
		history.findIndex(row => row.image_id === analysis?.image_id)
	);

	let visibleImages = $derived.by(() => {
		const start = Math.max(
			0,
			Math.min(selectedIndex - 2, history.length - 5)
		);

		return history.slice(start, start + 5);
	});

	const green = '#46613D';

	function t(de, en, sq) {
		const language = getLocale();

		if (language === 'en') return en;
		if (language === 'sq') return sq;

		return de;
	}

	function locale() {
		return t('de-DE', 'en-GB', 'sq-AL');
	}

	function hasValue(value) {
		return value !== null &&
			value !== undefined &&
			value !== '' &&
			Number.isFinite(Number(value));
	}

	function formatValue(value, digits = 1, unit = '') {
		if (!hasValue(value)) return '–';

		const formatted = Number(value).toLocaleString(locale(), {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits
		});

		return unit ? `${formatted} ${unit}` : formatted;
	}

	function formatDate(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		return date.toLocaleString(locale(), {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	function shortDate(value) {
		if (!value) return '–';

		const date = new Date(value);

		if (!Number.isFinite(date.getTime())) return '–';

		return date.toLocaleDateString(locale(), {
			day: '2-digit',
			month: '2-digit'
		});
	}

	function percentage(value) {
		if (!hasValue(value)) return 0;

		return Math.max(0, Math.min(100, Number(value)));
	}

	function imageAvailable(path) {
		return typeof path === 'string' &&
			path.startsWith('/uploads/');
	}

	function healthColor(value) {
		if (!hasValue(value)) return '#A3ADA5';
		if (Number(value) >= 75) return '#46613D';
		if (Number(value) >= 50) return '#B99B42';

		return '#B56F63';
	}

	function selectImage(id) {
		selectedId = id;
	}

	function previousImage() {
		if (selectedIndex > 0) {
			selectedId = history[selectedIndex - 1].image_id;
		}
	}

	function nextImage() {
		if (selectedIndex >= 0 && selectedIndex < history.length - 1) {
			selectedId = history[selectedIndex + 1].image_id;
		}
	}

	async function refresh() {
		if (refreshing) return;

		refreshing = true;

		try {
			await invalidateAll();

			if (
				selectedId !== null &&
				!history.some(row => row.image_id === selectedId)
			) {
				selectedId = null;
			}

			refreshError = false;
			lastRefresh = Date.now();
			secondsSinceRefresh = 0;

		} catch {
			refreshError = true;

		} finally {
			refreshing = false;
		}
	}

	onMount(() => {
		lastRefresh = Date.now();

		const refreshTimer = setInterval(refresh, 5000);

		const secondsTimer = setInterval(() => {
			secondsSinceRefresh = Math.floor(
				(Date.now() - lastRefresh) / 1000
			);
		}, 1000);

		return () => {
			clearInterval(refreshTimer);
			clearInterval(secondsTimer);
		};
	});

	function closeOverlay() {
		expandedImage = false;
		activeChart = null;
		hoveredId = null;
	}

	function handleKeydown(event) {
		if (event.key === 'Escape') {
			closeOverlay();
		}
	}

	let referenceStatus = $derived(
		analysis?.reference_id == null
			? '–'
			: analysis.reference_approved_at
				? t('Bestätigt', 'Approved', 'Miratuar')
				: t('Vorläufig', 'Provisional', 'E përkohshme')
	);

	let calibrated = $derived(
		hasValue(analysis?.mm_per_px) &&
		Number(analysis.mm_per_px) > 0
	);

	let previousAnalysis = $derived(
		selectedIndex > 0 ? history[selectedIndex - 1] : null
	);

	function dailyDifference(key) {
		if (
			!hasValue(analysis?.[key]) ||
			!hasValue(previousAnalysis?.[key])
		) {
			return null;
		}

		if (
			analysis.pipeline_version !== previousAnalysis.pipeline_version
		) {
			return null;
		}

		const days = (
			new Date(analysis.captured_at).getTime() -
			new Date(previousAnalysis.captured_at).getTime()
		) / 86400000;

		if (!Number.isFinite(days) || days <= 0) return null;

		return (
			Number(analysis[key]) -
			Number(previousAnalysis[key])
		) / days;
	}

	function signedValue(value, digits = 1, unit = '') {
		if (!hasValue(value)) return '';

		return `${Number(value) > 0 ? '+' : ''}${formatValue(value, digits, unit)}`;
	}

	// Kennzahlen

	let measurements = $derived([
		{
			icon: 'leaf',
			label: t('Pflanzenpixel', 'Plant pixels', 'Pikselët e bimës'),
			value: formatValue(analysis?.plant_pixels, 0, 'px'),
			trend: analysis?.visible_pixel_change_per_day,
			detail: hasValue(analysis?.visible_pixel_change_per_day)
				? `${signedValue(analysis.visible_pixel_change_per_day, 1, 'px')} / ${t('Tag', 'day', 'ditë')}`
				: ''
		},
		{
			icon: 'layers',
			label: t('Blattabdeckung', 'Leaf coverage', 'Mbulimi me gjethe'),
			value: formatValue(analysis?.leaf_coverage_pct, 3, '%'),
			trend: dailyDifference('leaf_coverage_pct'),
			detail: hasValue(dailyDifference('leaf_coverage_pct'))
				? `${signedValue(dailyDifference('leaf_coverage_pct'), 3)} ${t('Pkt. / Tag', 'pp/day', 'pikë/ditë')}`
				: ''
		},
		{
			icon: 'diameter',
			label: t('Durchmesser', 'Diameter', 'Diametri'),
			value: hasValue(analysis?.diameter_mm)
				? formatValue(analysis.diameter_mm, 1, 'mm')
				: formatValue(analysis?.leaf_diameter_px, 1, 'px'),
			trend: hasValue(analysis?.diameter_mm)
				? dailyDifference('diameter_mm')
				: dailyDifference('leaf_diameter_px'),
			detail: hasValue(analysis?.diameter_mm)
				? hasValue(dailyDifference('diameter_mm'))
					? `${signedValue(dailyDifference('diameter_mm'), 1, 'mm')} / ${t('Tag', 'day', 'ditë')}`
					: ''
				: hasValue(dailyDifference('leaf_diameter_px'))
					? `${signedValue(dailyDifference('leaf_diameter_px'), 1, 'px')} / ${t('Tag', 'day', 'ditë')}`
					: ''
		},
		{
			icon: 'growth',
			label: t('Wachstumsrate', 'Growth rate', 'Shkalla e rritjes'),
			value: hasValue(analysis?.growth_rate_pct_per_day)
				? `${formatValue(analysis.growth_rate_pct_per_day, 3, '%')} / ${t('Tag', 'day', 'ditë')}`
				: '–',
			detail: '',
			trend: null
		},
		{
			icon: 'leaf',
			label: t('Sichtbare Blätter', 'Visible leaves', 'Gjethet e dukshme'),
			value: formatValue(analysis?.visible_leaf_count, 0),
			detail: '',
			trend: null
		},
		{
			icon: 'area',
			label: t('Blattfläche', 'Leaf area', 'Sipërfaqja e gjetheve'),
			value: formatValue(analysis?.leaf_area_cm2, 2, 'cm²'),
			detail: !calibrated
				? t('Kalibrierung nötig', 'Calibration required', 'Kërkohet kalibrimi')
				: '',
			trend: null
		}
	]);

	// Gesundheits-Teilbewertungen

	let subscores = $derived([
		{
			key: 'score_green',
			label: t('Farbverteilung', 'Colour distribution', 'Shpërndarja e ngjyrave'),
			color: '#365A30'
		},
		{
			key: 'score_yellow',
			label: t('Gelbveränderung', 'Yellow change', 'Ndryshimi i së verdhës'),
			color: '#D4AA20'
		},
		{
			key: 'score_brown',
			label: t('Braunveränderung', 'Brown change', 'Ndryshimi i kafes'),
			color: '#885737'
		},
		{
			key: 'score_saturation',
			label: t('Sättigungsveränderung', 'Saturation change', 'Ndryshimi i saturimit'),
			color: '#308DB4'
		},
		{
			key: 'score_hue',
			label: t('Farbtonveränderung', 'Hue change', 'Ndryshimi i tonalitetit'),
			color: '#8050B0'
		}
	]);

	let colorMeasurements = $derived([
		{
			label: t('Durchschnittliche Farbe', 'Average colour', 'Ngjyra mesatare'),
			value: analysis?.color_hex ?? '–'
		},
		{
			label: 'Greenness Index',
			value: formatValue(analysis?.greenness_index, 3)
		},
		{
			label: t('Gelbanteil', 'Yellow fraction', 'Pjesa e verdhë'),
			value: formatValue(analysis?.yellow_fraction_pct, 2, '%')
		},
		{
			label: t('Braunanteil', 'Brown fraction', 'Pjesa kafe'),
			value: formatValue(analysis?.brown_fraction_pct, 2, '%')
		},
		{
			label: 'RGB',
			value: [
				formatValue(analysis?.mean_r),
				formatValue(analysis?.mean_g),
				formatValue(analysis?.mean_b)
			].join(' / ')
		},
		{
			label: t('Farbton', 'Hue', 'Tonaliteti'),
			value: formatValue(analysis?.mean_hue)
		},
		{
			label: t('Sättigung', 'Saturation', 'Saturimi'),
			value: formatValue(analysis?.mean_saturation)
		}
	]);

	let growthMetrics = $derived([
		{
			key: 'plant_pixels',
			label: t('Pflanzenpixel', 'Plant pixels', 'Pikselët e bimës'),
			unit: 'px',
			digits: 0
		},
		{
			key: 'leaf_coverage_pct',
			label: t('Blattabdeckung', 'Leaf coverage', 'Mbulimi me gjethe'),
			unit: '%',
			digits: 3
		},
		{
			key: 'leaf_diameter_px',
			label: t('Durchmesser (Pixel)', 'Diameter (pixels)', 'Diametri (pikselë)'),
			unit: 'px',
			digits: 1
		},
		{
			key: 'diameter_mm',
			label: t('Durchmesser (mm)', 'Diameter (mm)', 'Diametri (mm)'),
			unit: 'mm',
			digits: 1
		},
		{
			key: 'growth_rate_pct_per_day',
			label: t('Tägliche Wachstumsrate', 'Daily growth rate', 'Rritja ditore'),
			unit: '%',
			digits: 3
		},
		{
			key: 'visible_leaf_count',
			label: t('Sichtbare Blätter', 'Visible leaves', 'Gjethet e dukshme'),
			unit: '',
			digits: 0
		},
		{
			key: 'leaf_area_cm2',
			label: t('Blattfläche', 'Leaf area', 'Sipërfaqja e gjetheve'),
			unit: 'cm²',
			digits: 2
		}
	]);

	let charts = $derived([
		{
			id: 'health',
			icon: 'heart',
			title: t('Pflanzengesundheit', 'Plant health', 'Shëndeti i bimës'),
			subtitle: 'Health Score',
			unit: '',
			digits: 1,
			fixedMaximum: 100,
			health: true,
			area: true,
			series: [
				{
					key: 'health_score',
					label: 'Health Score',
					color: green
				}
			]
		},
		{
			id: 'growth',
			icon: 'layers',
			title: t('Pflanzenwachstum', 'Plant growth', 'Rritja e bimës'),
			subtitle: t('Pflanzenpixel', 'Plant pixels', 'Pikselët'),
			unit: 'px',
			digits: 0,
			fixedMaximum: null,
			health: false,
			area: true,
			series: [
				{
					key: 'plant_pixels',
					label: t('Pflanzenpixel', 'Plant pixels', 'Pikselët'),
					color: green
				}
			]
		},
		{
			id: 'subscores',
			icon: 'chart',
			title: 'Health Subscores',
			subtitle: t('Verlauf', 'History', 'Historiku'),
			unit: '',
			digits: 1,
			fixedMaximum: 100,
			health: true,
			area: false,
			series: subscores
		}
	]);

	let chartRows = $derived(
		history.filter(row =>
			row.captured_at &&
			Number.isFinite(new Date(row.captured_at).getTime())
		)
	);

	function openChart(id) {
		activeChart = id;
		chartPeriod = 0;
		detailedScale = false;
		growthMetric = 'plant_pixels';
		hiddenSeries = [];
		hoveredId = null;
	}

	let expandedChart = $derived.by(() => {
		const original = charts.find(chart => chart.id === activeChart);

		if (!original) return null;

		if (original.id === 'growth') {
			const metric = growthMetrics.find(
				item => item.key === growthMetric
			);

			if (!metric) return original;

			return {
				...original,
				subtitle: metric.label,
				unit: metric.unit,
				digits: metric.digits,
				fixedMaximum: metric.key === 'leaf_coverage_pct' ? 100 : null,
				series: [
					{
						key: metric.key,
						label: metric.label,
						color: green
					}
				]
			};
		}

		return {
			...original,
			series: original.series.filter(
				series => !hiddenSeries.includes(series.key)
			)
		};
	});

	let expandedRows = $derived.by(() => {
		if (chartPeriod === 0 || chartRows.length === 0) {
			return chartRows;
		}

		const lastTime = new Date(
			chartRows[chartRows.length - 1].captured_at
		).getTime();

		return chartRows.filter(row =>
			new Date(row.captured_at).getTime() >=
			lastTime - chartPeriod * 86400000
		);
	});

	let hoveredRow = $derived(
		expandedRows.find(row => row.image_id === hoveredId) ?? null
	);

	function toggleSeries(key) {
		if (hiddenSeries.includes(key)) {
			hiddenSeries = hiddenSeries.filter(item => item !== key);

		} else if (hiddenSeries.length < subscores.length - 1) {
			hiddenSeries = [...hiddenSeries, key];
		}
	}

	// Diagrammberechnung

	function chartValues(chart, rows) {
		return rows.flatMap(row =>
			chart.series
				.filter(series => hasValue(row[series.key]))
				.map(series => Number(row[series.key]))
		);
	}

	function chartBounds(chart, rows, detailed = false) {
		const values = chartValues(chart, rows);

		if (values.length === 0) {
			return {
				min: 0,
				max: chart.fixedMaximum ?? 100
			};
		}

		const minimum = Math.min(...values);
		const maximum = Math.max(...values);

		if (chart.fixedMaximum !== null && !detailed) {
			return {
				min: Math.min(0, minimum),
				max: Math.max(chart.fixedMaximum, maximum)
			};
		}

		if (chart.health && detailed) {
			return {
				min: Math.max(
					0,
					Math.min(95, Math.floor(minimum) - 1)
				),
				max: Math.max(100, maximum)
			};
		}

		const spread = Math.max(
			maximum - minimum,
			Math.abs(maximum) * 0.05,
			0.01
		);

		if (detailed) {
			return {
				min: minimum - spread * 0.1,
				max: maximum + spread * 0.1
			};
		}

		const magnitude = Math.pow(
			10,
			Math.floor(
				Math.log10(
					Math.max(Math.abs(maximum), Math.abs(minimum), 0.01)
				)
			)
		);

		return {
			min: Math.min(
				0,
				Math.floor(minimum / magnitude) * magnitude
			),
			max: Math.max(
				magnitude,
				Math.ceil(maximum / magnitude) * magnitude
			)
		};
	}

	function xPosition(row, rows, width, padding) {
		if (rows.length < 2) return width / 2;

		const first = new Date(rows[0].captured_at).getTime();

		const last = new Date(
			rows[rows.length - 1].captured_at
		).getTime();

		const current = new Date(row.captured_at).getTime();

		if (last === first) {
			return padding.left +
				rows.findIndex(item => item.image_id === row.image_id) /
				(rows.length - 1) *
				(width - padding.left - padding.right);
		}

		return padding.left +
			(current - first) / (last - first) *
			(width - padding.left - padding.right);
	}

	function yPosition(value, bounds, height, padding) {
		const plotHeight = height - padding.top - padding.bottom;

		return padding.top + plotHeight -
			(Number(value) - bounds.min) /
			(bounds.max - bounds.min) * plotHeight;
	}

	function chartSegments(rows, series, healthChart) {
		const segments = [];

		let current = [];
		let previous = null;

		for (const row of rows) {
			if (!hasValue(row[series.key])) {
				if (current.length) segments.push(current);

				current = [];
				previous = null;

				continue;
			}

			const compatible = !previous || (
				healthChart
					? previous.reference_id === row.reference_id &&
						previous.scoring_version === row.scoring_version
					: previous.pipeline_version === row.pipeline_version
			);

			if (!compatible && current.length) {
				segments.push(current);
				current = [];
			}

			current.push(row);
			previous = row;
		}

		if (current.length) {
			segments.push(current);
		}

		return segments;
	}

	function linePath(segment, rows, series, bounds, width, height, padding) {
		return segment.map((row, index) => {
			const x = xPosition(row, rows, width, padding);

			const y = yPosition(
				row[series.key],
				bounds,
				height,
				padding
			);

			return `${index === 0 ? 'M' : 'L'} ${x} ${y}`;
		}).join(' ');
	}

	function areaPath(segment, rows, series, bounds, width, height, padding) {
		if (segment.length < 2) return '';

		const baseline = yPosition(
			Math.max(bounds.min, Math.min(0, bounds.max)),
			bounds,
			height,
			padding
		);

		return `${linePath(segment, rows, series, bounds, width, height, padding)}
			L ${xPosition(segment[segment.length - 1], rows, width, padding)} ${baseline}
			L ${xPosition(segment[0], rows, width, padding)} ${baseline}
			Z`;
	}

	function chartLabels(rows, count = 5) {
		if (rows.length <= count) return rows;

		return Array.from(
			{ length: count },
			(_, index) =>
				rows[Math.round(index * (rows.length - 1) / (count - 1))]
		);
	}

	function axisLabel(value) {
		if (Math.abs(value) >= 1000) {
			return formatValue(value, 0);
		}

		return formatValue(
			value,
			Number.isInteger(value)
				? 0
				: Math.abs(value) < 1
					? 3
					: 1
		);
	}

	function chartStatistics(chart, rows) {
		if (chart.series.length !== 1) return null;

		const values = chartValues(chart, rows);

		if (!values.length) return null;

		return {
			min: Math.min(...values),
			max: Math.max(...values),
			average: values.reduce((sum, value) => sum + value, 0) / values.length,
			latest: values[values.length - 1]
		};
	}

	let statistics = $derived(
		expandedChart
			? chartStatistics(expandedChart, expandedRows)
			: null
	);
</script>

<svelte:head>
	<title>
		{t('Pflanzenanalyse', 'Plant analysis', 'Analiza e bimës')} · BioBox
	</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<!-- ICONS -->

{#snippet icon(name, size = 'h-5 w-5')}
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.65"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={size}
		aria-hidden="true"
	>
		{#if name === 'leaf'}
			<path d="M20 3C8 3 3 8 5 15s15 8 15-12ZM3 21 15 9" />

		{:else if name === 'layers'}
			<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" />

		{:else if name === 'diameter'}
			<circle cx="12" cy="12" r="9" />
			<path d="m6 18 12-12M12 6h6v6" />

		{:else if name === 'growth'}
			<path d="m3 17 6-6 4 4 8-10M15 5h6v6" />

		{:else if name === 'area'}
			<path d="M9 3H3v6M15 3h6v6M21 15v6h-6M3 15v6h6" />

		{:else if name === 'heart'}
			<path d="M20 5c-3-3-7-1-8 2-2-3-6-5-9-2-5 5 3 12 9 16 6-4 13-11 8-16Z" />
			<path d="M5 12h4l2-4 3 8 2-4h3" />

		{:else if name === 'chart'}
			<path d="M4 20V10h3v10M10 20V4h3v16M16 20v-7h3v7M2 20h20" />

		{:else if name === 'color'}
			<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 1-4 2 2 0 0 1 2-3h1a3 3 0 0 0 3-3c0-5-4-8-9-8Z" />
			<circle cx="7" cy="10" r="1" />
			<circle cx="11" cy="7" r="1" />
			<circle cx="16" cy="8" r="1" />

		{:else if name === 'refresh'}
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <path d="M3 21v-5h5" />

		{:else if name === 'expand'}
			<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />

		{:else if name === 'left'}
			<path d="m15 6-6 6 6 6" />

		{:else if name === 'right'}
			<path d="m9 6 6 6-6 6" />

		{:else if name === 'down'}
			<path d="m6 9 6 6 6-6" />

		{:else if name === 'calendar'}
			<rect x="3" y="5" width="18" height="16" rx="2" />
			<path d="M7 3v4M17 3v4M3 10h18" />

		{:else if name === 'info'}
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v6M12 7h.01" />

		{:else if name === 'settings'}
			<circle cx="12" cy="12" r="3" />
			<path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3" />

		{:else if name === 'camera'}
			<rect x="3" y="6" width="18" height="15" rx="2" />
			<circle cx="12" cy="13" r="4" />
			<path d="M8 6l2-3h4l2 3" />

		{:else if name === 'close'}
			<path d="m6 6 12 12M18 6 6 18" />
		{/if}
	</svg>
{/snippet}

{#snippet detailRow(label, value)}
	<div class="flex items-center justify-between gap-3 border-b border-[#E5E8E0] py-2 last:border-0">

		<span class="text-xs">{label}</span>

		<span class="break-words text-right text-xs font-semibold">
			{value}
		</span>

	</div>
{/snippet}

<!-- DIAGRAMME -->

{#snippet renderChart(chart, rows, large = false)}
	{@const width = large ? 950 : 420}
	{@const height = large ? 340 : 140}
	{@const padding = large
		? { left: 78, right: 30, top: 25, bottom: 40 }
		: { left: 52, right: 20, top: 12, bottom: 23 }}
	{@const bounds = chartBounds(chart, rows, large && detailedScale)}

	{#if chartValues(chart, rows).length > 0}

		<svg
			viewBox={`0 0 ${width} ${height}`}
			class="w-full"
			role="group"
			aria-label={chart.title}
		>

			<defs>
				<linearGradient
					id={`fill-${chart.id}-${large ? 'large' : 'small'}`}
					x1="0%"
					y1="0%"
					x2="0%"
					y2="100%"
				>
					<stop offset="0%" stop-color="#8DAB80" stop-opacity="0.32" />
					<stop offset="100%" stop-color="#8DAB80" stop-opacity="0.03" />
				</linearGradient>
			</defs>

			{#each [0, 0.25, 0.5, 0.75, 1] as tick}
				{@const value = bounds.min + (bounds.max - bounds.min) * tick}

				<line
					x1={padding.left}
					y1={yPosition(value, bounds, height, padding)}
					x2={width - padding.right}
					y2={yPosition(value, bounds, height, padding)}
					stroke="#E2E6DE"
					stroke-width="0.8"
				/>

				<text
					x={padding.left - 10}
					y={yPosition(value, bounds, height, padding) + 4}
					text-anchor="end"
					font-size={large ? 12 : 10}
					fill="#606B61"
				>
					{axisLabel(value)}
					{chart.unit === '%' ? '%' : ''}
				</text>

			{/each}

			{#each chartLabels(rows, large ? 7 : 5) as row}

				<text
					x={xPosition(row, rows, width, padding)}
					y={height - 5}
					text-anchor="middle"
					font-size={large ? 12 : 10}
					fill="#606B61"
				>
					{large && chartPeriod === 1
						? new Date(row.captured_at).toLocaleTimeString(locale(), {
							hour: '2-digit',
							minute: '2-digit'
						})
						: shortDate(row.captured_at)}
				</text>

			{/each}

			{#if large && rows.some(row => row.image_id === analysis?.image_id)}

				<line
					x1={xPosition(analysis, rows, width, padding)}
					x2={xPosition(analysis, rows, width, padding)}
					y1={padding.top}
					y2={height - padding.bottom}
					stroke="#A3B49C"
					stroke-dasharray="4 4"
				/>

			{/if}

			{#each chart.series as series}

				{#each chartSegments(rows, series, chart.health) as segment}

					{#if chart.area && segment.length > 1}

						<path
							d={areaPath(segment, rows, series, bounds, width, height, padding)}
							fill={`url(#fill-${chart.id}-${large ? 'large' : 'small'})`}
						/>

					{/if}

					<path
						d={linePath(segment, rows, series, bounds, width, height, padding)}
						fill="none"
						stroke={series.color}
						stroke-width={large ? 2.3 : 1.9}
						stroke-linecap="round"
						stroke-linejoin="round"
					/>

				{/each}

				{#each rows as row}

					{#if hasValue(row[series.key])}

						<circle
							cx={xPosition(row, rows, width, padding)}
							cy={yPosition(row[series.key], bounds, height, padding)}
							r={large ? 4 : 2.8}
							fill={series.color}
							stroke="#FCFCF9"
							stroke-width="0.8"
						>
							<title>
								{formatDate(row.captured_at)}:
								{series.label} –
								{formatValue(row[series.key], chart.digits, chart.unit)}
							</title>
						</circle>

					{/if}

				{/each}

			{/each}

			{#if large}

				{#each rows as row}

					<rect
						x={xPosition(row, rows, width, padding) - 7}
						y={padding.top}
						width="14"
						height={height - padding.top - padding.bottom}
						fill="transparent"
						class="cursor-pointer"
						role="button"
						tabindex="0"
						aria-label={formatDate(row.captured_at)}
						onmouseenter={() => hoveredId = row.image_id}
						onfocus={() => hoveredId = row.image_id}
						onclick={() => {
							hoveredId = row.image_id;
							selectImage(row.image_id);
						}}
						onkeydown={(event) => {
							if (event.key === 'Enter' || event.key === ' ') {
								event.preventDefault();
								hoveredId = row.image_id;
								selectImage(row.image_id);
							}
						}}
					/>

				{/each}

			{/if}

		</svg>

	{:else}

		<div class={`flex items-center justify-center text-center text-sm text-[#697368]
			${large ? 'h-[300px]' : 'h-[130px]'}`}
		>
			{t(
				'Keine Messwerte verfügbar.',
				'No measurements available.',
				'Nuk ka matje.'
			)}
		</div>

	{/if}
{/snippet}

<!-- HAUPTSEITE -->

<div class="min-h-screen bg-[#F0F1EB] px-6 py-6 text-[#20251F] sm:px-8">

	<AppHeader active="pflanzenanalyse" />

	<main class="mx-auto max-w-[1600px] pb-10 pt-5">

		<!-- HEADER -->

		<header class="mb-5 flex flex-wrap items-center justify-between gap-4">

			<div class="flex items-center gap-4">

				<div class="text-[#46613D]">
					{@render icon('leaf', 'h-10 w-10')}
				</div>

				<div>

					<h1 class="text-[27px] font-semibold leading-tight tracking-tight">
						{t('Pflanzenanalyse', 'Plant analysis', 'Analiza e bimës')}
					</h1>

					<p class="mt-1 text-[13px] text-[#606B61]">
						{t(
							'Analyse der Pflanzengesundheit, des Wachstums und der Pflanzenentwicklung',
							'Analysis of plant health, growth and development',
							'Analiza e shëndetit, rritjes dhe zhvillimit të bimës'
						)}
					</p>

				</div>

			</div>

			<!-- AKTUALISIERUNG WIE AUF DEN ANDEREN SEITEN -->

			<div class="flex flex-wrap items-center gap-4">

				<div class="flex items-center gap-2 text-xs">

					<span class="text-[#606B61]">
						{t('Letzte Analyse:', 'Last analysis:', 'Analiza e fundit:')}
					</span>

					<span class="font-medium text-[#20251F]">
						{formatDate(latest?.computed_at ?? latest?.processed_at)}
					</span>

				</div>

				<div class="flex items-center rounded-lg border border-[#D5DBD0] bg-[#FCFCF9] px-4 py-2.5">

					<button
						onclick={() => selectedId = null}
						class="flex items-center gap-2 text-xs font-semibold"
					>

						<span class={`h-2.5 w-2.5 rounded-full ${
							refreshError
								? 'bg-[#929B90]'
								: !latest
									? 'bg-[#929B90]'
									: selectedId === null
										? 'bg-[#54734B]'
										: 'bg-[#B99B55]'
						}`}></span>

						<span class="text-[#606B61]">
							{refreshError
								? t('Verbindungsfehler', 'Connection error', 'Gabim lidhjeje')
								: !latest
									? t('Keine Daten', 'No data', 'Pa të dhëna')
									: selectedId === null
										? t('Neueste Aufnahme', 'Latest image', 'Imazhi më i fundit')
										: t('Historisch', 'Historical', 'Historik')}
						</span>

					</button>

					<div class="mx-3 h-4 w-px bg-[#D5DBD0]"></div>

					<button
						onclick={refresh}
						disabled={refreshing}
						class="flex items-center gap-2 text-xs text-[#606B61] hover:text-[#46613D]"
					>

						<span class={refreshing ? 'animate-spin' : ''}>
							{@render icon('refresh', 'h-4 w-4')}
						</span>

						<span>
							{refreshing
								? t('Aktualisierung...', 'Refreshing...', 'Duke përditësuar...')
								: t(
									`Aktualisiert vor ${secondsSinceRefresh} s`,
									`Updated ${secondsSinceRefresh} s ago`,
									`Përditësuar para ${secondsSinceRefresh} s`
								)}
						</span>

					</button>

				</div>

			</div>

		</header>

		{#if refreshError}

			<div class="mb-3 rounded-lg bg-[#EFE6D7] p-3 text-xs text-[#8C754D]">
				{t(
					'Aktualisierung fehlgeschlagen.',
					'Refresh failed.',
					'Përditësimi dështoi.'
				)}
			</div>

		{/if}

		{#if analysis}

			<!-- KENNZAHLEN -->

			<section class="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">

				{#each measurements as measurement}

					<div class="min-w-0 rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] p-3 shadow-sm">

						<div class="flex items-start gap-3">

							<div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#E9EDE3] text-[#46613D]">
								{@render icon(measurement.icon, 'h-6 w-6')}
							</div>

							<div class="min-w-0">

								<p class="text-[12px] font-medium leading-4">
									{measurement.label}
								</p>

								<p class="mt-1 break-words text-[19px] font-semibold leading-tight tracking-tight tabular-nums">
									{measurement.value}
								</p>

								{#if measurement.detail}

									<div
										class="mt-1 flex items-center gap-1 text-[11px]"
										class:text-green-700={hasValue(measurement.trend) && Number(measurement.trend) > 0}
										class:text-red-700={hasValue(measurement.trend) && Number(measurement.trend) < 0}
									>

										{#if hasValue(measurement.trend) && Number(measurement.trend) !== 0}

											<span>
												{Number(measurement.trend) > 0 ? '↑' : '↓'}
											</span>

										{/if}

										{measurement.detail}

									</div>

								{/if}

							</div>

						</div>

					</div>

				{/each}

			</section>

			<!-- FOTO / HEALTH SCORE / SUBSCORES -->

			<div class="mt-5 grid grid-cols-1 items-stretch gap-3 xl:grid-cols-[1.5fr_1fr_1fr]">

				<!-- PFLANZENFOTO -->

				<section class="flex min-w-0 flex-col rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] p-2 shadow-sm">

					<div class="relative flex min-h-[340px] flex-1 items-center justify-center overflow-hidden rounded-lg bg-[#E2E6DD]">

						{#if imageAvailable(analysis.file_path)}

							<img
								src={analysis.file_path}
								alt={t('Pflanzenaufnahme', 'Plant photograph', 'Fotografia e bimës')}
								class="absolute inset-0 h-full w-full object-contain"
							/>

							<button
								onclick={() => expandedImage = true}
								aria-label={t('Bild vergrößern', 'Expand image', 'Zmadho imazhin')}
								class="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-lg bg-black/65 text-white hover:bg-black/80"
							>
								{@render icon('expand')}
							</button>

						{:else}

							<p class="text-sm text-[#606B61]">
								{t('Kein Bild verfügbar', 'No image available', 'Nuk ka imazh')}
							</p>

						{/if}

						<button
							onclick={previousImage}
							disabled={selectedIndex <= 0}
							aria-label={t('Vorheriges Bild', 'Previous image', 'Imazhi i mëparshëm')}
							class="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 disabled:opacity-30"
						>
							{@render icon('left')}
						</button>

						<button
							onclick={nextImage}
							disabled={selectedIndex < 0 || selectedIndex >= history.length - 1}
							aria-label={t('Nächstes Bild', 'Next image', 'Imazhi tjetër')}
							class="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 disabled:opacity-30"
						>
							{@render icon('right')}
						</button>

						<div class="absolute bottom-3 left-3 flex items-center gap-2 rounded-md bg-black/65 px-3 py-2 text-xs text-white">

							{@render icon('calendar', 'h-4 w-4')}

							{t('Aufnahme', 'Captured', 'Fotografuar')}:
							{formatDate(analysis.captured_at)}

						</div>

					</div>

					<!-- BILDERGALERIE -->

					<div class="flex items-center gap-3 px-2 pb-1 pt-2">

						<button
							onclick={previousImage}
							disabled={selectedIndex <= 0}
							aria-label={t('Vorheriges Bild', 'Previous image', 'Imazhi i mëparshëm')}
							class="flex w-7 shrink-0 justify-center disabled:opacity-25"
						>
							{@render icon('left')}
						</button>

						<div class="grid min-w-0 flex-1 grid-cols-5 gap-2">

							{#each visibleImages as row}

								<button
									onclick={() => selectImage(row.image_id)}
									aria-pressed={row.image_id === analysis.image_id}
									class="min-w-0 rounded-lg border p-1
									{row.image_id === analysis.image_id
										? 'border-[#46613D] bg-[#E5EDDF]'
										: 'border-transparent hover:bg-[#E9EDE5]'}"
								>

									{#if imageAvailable(row.file_path)}

										<img
											src={row.file_path}
											alt={formatDate(row.captured_at)}
											loading="lazy"
											class="h-12 w-full rounded-md object-cover"
										/>

									{:else}

										<div class="flex h-12 items-center justify-center rounded-md bg-[#E4E8DF]">
											–
										</div>

									{/if}

									<p class="mt-1 text-[11px] font-medium">
										{shortDate(row.captured_at)}
									</p>

								</button>

							{/each}

						</div>

						<button
							onclick={nextImage}
							disabled={selectedIndex < 0 || selectedIndex >= history.length - 1}
							aria-label={t('Nächstes Bild', 'Next image', 'Imazhi tjetër')}
							class="flex w-7 shrink-0 justify-center disabled:opacity-25"
						>
							{@render icon('right')}
						</button>

					</div>

				</section>

				<!-- PFLANZENGESUNDHEIT -->

				<section class="min-w-0 rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] p-4 shadow-sm">

					<div class="flex items-center gap-3">

						<div class="text-[#46613D]">
							{@render icon('heart', 'h-7 w-7')}
						</div>

						<h2 class="text-[17px] font-semibold tracking-tight">
							{t('Pflanzengesundheit', 'Plant health', 'Shëndeti i bimës')}
						</h2>

					</div>

					<div class="my-5 grid items-center gap-3 sm:grid-cols-2">

						<div class="relative mx-auto aspect-square w-full max-w-[180px]">

							<svg viewBox="0 0 120 120" class="h-full w-full -rotate-90">

								<circle
									cx="60"
									cy="60"
									r="49"
									fill="none"
									stroke="#E1E7DB"
									stroke-width="8"
								/>

								{#if hasValue(analysis.health_score)}

									<circle
										cx="60"
										cy="60"
										r="49"
										fill="none"
										stroke={healthColor(analysis.health_score)}
										stroke-width="8"
										stroke-linecap="round"
										stroke-dasharray={`${percentage(analysis.health_score) * 3.079} 307.9`}
									/>

								{/if}

							</svg>

							<div class="absolute inset-0 flex flex-col items-center justify-center">

								<p class="text-[34px] font-semibold leading-none tracking-tight">
									{formatValue(analysis.health_score)}
								</p>

								<p class="mt-1 text-xs">/ 100</p>

								<p class="mt-2 text-xs">
									Health Score
								</p>

							</div>

						</div>

						<div>

							<span
								class="inline-block rounded-full bg-[#DFEAD5] px-5 py-1.5 text-xs font-semibold"
								style={`color: ${healthColor(analysis.health_score)}`}
							>
								{analysis.health_category ??
									t('Keine Bewertung', 'No assessment', 'Pa vlerësim')}
							</span>

							<p class="mt-3 text-xs leading-5">
								{t(
									'Bewertung des Pflanzenzustands im Vergleich zur Referenz.',
									'Assessment of plant condition relative to its reference.',
									'Vlerësimi i gjendjes së bimës në krahasim me referencën.'
								)}
							</p>

							<div class="mt-4 flex items-center gap-2 rounded-lg bg-[#EDF0E8] p-3">

								<div class="text-[#46613D]">
									{@render icon('growth', 'h-6 w-6')}
								</div>

								<div>

									<p
										class="text-lg font-semibold"
										class:text-green-700={hasValue(analysis.health_trend_24h) && Number(analysis.health_trend_24h) > 0}
										class:text-red-700={hasValue(analysis.health_trend_24h) && Number(analysis.health_trend_24h) < 0}
									>
										{signedValue(analysis.health_trend_24h) || '–'}
									</p>

									<p class="text-[10px] leading-4">
										{t(
											'Gesundheitstrend (24 h)',
											'Health trend (24 h)',
											'Trendi i shëndetit (24 h)'
										)}
									</p>

								</div>

							</div>

						</div>

					</div>

					<div class="border-t border-[#E5E8E0] pt-1">

						<div class="flex items-center justify-between border-b border-[#E5E8E0] py-2.5">

							<span class="text-xs">
								{t('Referenz', 'Reference', 'Referenca')}
							</span>

							<div class="flex items-center gap-2 text-xs font-semibold">

								<span class="h-2 w-2 rounded-full
									{analysis.reference_approved_at
										? 'bg-green-700'
										: 'bg-[#B99B55]'}">
								</span>

								{referenceStatus}

							</div>

						</div>

						{@render detailRow(
							'Scoring-Version',
							analysis.scoring_version ?? '–'
						)}

						{@render detailRow(
							t('Messmodus', 'Measurement mode', 'Mënyra e matjes'),
							analysis.measurement_mode === 'pixels'
								? t('Pixel', 'Pixels', 'Pikselë')
								: analysis.measurement_mode ?? '–'
						)}

						<div class="flex items-center justify-between gap-3 py-2.5">

							<span class="text-xs">
								{t('Kalibrierung', 'Calibration', 'Kalibrimi')}
							</span>

							<span class="rounded-full px-3 py-1 text-[11px]
								{calibrated
									? 'bg-[#DFEAD5] text-[#46613D]'
									: 'bg-[#F3E5CA] text-[#8A642E]'}"
							>
								{calibrated
									? t('Kalibriert', 'Calibrated', 'Kalibruar')
									: t('Nicht verfügbar', 'Unavailable', 'Nuk disponohet')}
							</span>

						</div>

					</div>

					<p class="mt-3 text-[10px] leading-4 text-[#697368]">
						{t(
							'Relative Bewertung, keine biologische Diagnose.',
							'Relative assessment, not a biological diagnosis.',
							'Vlerësim relativ, jo diagnozë biologjike.'
						)}
					</p>

				</section>

				<!-- RECHTE SPALTE -->

				<div class="flex min-w-0 flex-col gap-3">

					<!-- SUBSCORES -->

					<section class="rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] p-4 shadow-sm">

						<h2 class="text-[16px] font-semibold tracking-tight">
							{t(
								'Gesundheits-Teilscores',
								'Health subscores',
								'Nënvlerësimet e shëndetit'
							)}
						</h2>

						<div class="mt-5 space-y-4">

							{#each subscores as score}

								<div class="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_40px] items-center gap-2">

									<span class="text-[11px] leading-4">
										{score.label}
									</span>

									<div class="h-2.5 overflow-hidden rounded-full bg-[#E1E5DD]">

										<div
											class="h-full rounded-full bg-gradient-to-r from-[#365A30] to-[#63834C]"
											style={`width: ${percentage(analysis[score.key])}%`}
										></div>

									</div>

									<span class="text-right text-xs font-semibold">
										{formatValue(analysis[score.key], 1)}
									</span>

								</div>

							{/each}

						</div>

					</section>

					<!-- FARBANALYSE -->

					<section class="flex-1 rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] p-4 shadow-sm">

						<div class="flex items-center gap-3">

							<div class="text-[#46613D]">
								{@render icon('color', 'h-6 w-6')}
							</div>

							<h2 class="text-[16px] font-semibold">
								{t('Farbanalyse', 'Colour analysis', 'Analiza e ngjyrave')}
							</h2>

						</div>

						<div class="mt-3 grid grid-cols-[29%_minmax(0,1fr)] gap-4">

							<div
								class="min-h-[130px] rounded-lg"
								style={`background-color: ${
									/^#[0-9a-fA-F]{6}$/.test(analysis.color_hex ?? '')
										? analysis.color_hex
										: '#E1E5DD'
								}`}
							></div>

							<div class="min-w-0">

								{#each colorMeasurements as item}

									<div class="flex items-center justify-between gap-2 border-b border-[#E8EBE4] py-[3px] text-[11px] last:border-0">

										<span class="leading-4">
											{item.label}
										</span>

										<span class="break-words text-right font-semibold">
											{item.value}
										</span>

									</div>

								{/each}

							</div>

						</div>

					</section>

				</div>

			</div>

			<!-- ANALYSEHINWEISE -->

			{#if analysis.health_warnings}

				<div class="mt-3 rounded-lg border border-[#D8C5A8] bg-[#F1E9DC] px-4 py-3">

					<p class="text-xs font-semibold text-[#856D4A]">
						{t('Analysehinweise', 'Analysis warnings', 'Paralajmërimet')}
					</p>

					<p class="mt-1 whitespace-pre-line text-xs text-[#856D4A]">
						{analysis.health_warnings}
					</p>

				</div>

			{/if}

			<!-- DREI DIAGRAMME -->

			<div class="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-[1.1fr_1fr_1.55fr]">

				{#each charts as chart}

					<button
						onclick={() => openChart(chart.id)}
						class="group min-w-0 rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] p-3.5 text-left shadow-sm transition-all hover:border-[#91A58A] hover:shadow-md"
					>

						<div class="flex items-center justify-between gap-2">

							<div class="flex items-center gap-2">

								<div class="text-[#46613D]">
									{@render icon(chart.icon)}
								</div>

								<span class="text-[13px] font-semibold">
									{chart.title} ({chart.subtitle})
								</span>

							</div>

							<span class="shrink-0 text-[#697368] group-hover:text-[#46613D]">
								{@render icon('expand', 'h-4 w-4')}
							</span>

						</div>

						<div class="mt-3 flex items-center gap-2">

							<div class="min-w-0 flex-1">
								{@render renderChart(chart, chartRows)}
							</div>

							{#if chart.id === 'subscores'}

								<div class="shrink-0 space-y-2">

									{#each chart.series as series}

										<div class="flex items-center gap-1.5 text-[10px]">

											<span
												class="h-2 w-2 shrink-0 rounded-full"
												style={`background-color: ${series.color}`}
											></span>

											{series.label}

										</div>

									{/each}

								</div>

							{/if}

						</div>

					</button>

				{/each}

			</div>

			<!-- TECHNISCHE DETAILS UND ANALYSEINFORMATIONEN -->

			<div class="mt-4 grid grid-cols-1 items-start gap-3 md:grid-cols-2">

				<details class="group rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] shadow-sm">

					<summary class="flex cursor-pointer list-none items-center justify-between px-5 py-4">

						<div class="flex items-center gap-3">

							<div class="text-[#46613D]">
								{@render icon('settings', 'h-6 w-6')}
							</div>

							<span class="text-sm font-semibold">
								{t('Technische Details', 'Technical details', 'Detaje teknike')}
							</span>

						</div>

						<span class="transition-transform group-open:rotate-180">
							{@render icon('down')}
						</span>

					</summary>

					<div class="border-t border-[#E5E8E0] px-5 py-4">

						<!-- BILDQUALITÄT -->

						<div class="flex items-center justify-between gap-3">

							<h3 class="text-sm font-semibold">
								{t('Bildqualität', 'Image quality', 'Cilësia e imazhit')}
							</h3>

							<span class="rounded-full px-3 py-1 text-[11px] font-medium
								{Number(analysis.usable) === 1
									? 'bg-[#E0EAD7] text-[#46613D]'
									: 'bg-[#EFE6D7] text-[#8A642E]'}"
							>
								{analysis.usable == null
									? t('Nicht bewertet', 'Not assessed', 'Pa vlerësim')
									: Number(analysis.usable) === 1
										? t('Verwendbar', 'Usable', 'I përdorshëm')
										: t('Nicht verwendbar', 'Unusable', 'I papërdorshëm')}
							</span>

						</div>

						<div class="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">

							{#each [
								{
									label: t('Bildschärfe', 'Sharpness', 'Mprehtësia'),
									value: formatValue(analysis.sharpness, 1)
								},
								{
									label: t('Helligkeit', 'Brightness', 'Ndriçimi'),
									value: formatValue(analysis.image_brightness, 1)
								},
								{
									label: t('Bildrauschen', 'Noise', 'Zhurma'),
									value: formatValue(analysis.noise, 2)
								},
								{
									label: t('Überbelichtung', 'Overexposure', 'Mbiekspozimi'),
									value: formatValue(analysis.overexposed_pct, 2, '%')
								}
							] as metric}

								<div>

									<p class="text-[16px] font-semibold tabular-nums">
										{metric.value}
									</p>

									<p class="mt-1 text-[11px] text-[#697368]">
										{metric.label}
									</p>

								</div>

							{/each}

						</div>

						<!-- SEGMENTIERUNG -->

						<div class="mt-5 flex items-center gap-5 border-t border-[#E5E8E0] pt-4">

							<div class="relative h-20 w-20 shrink-0">

								<svg viewBox="0 0 100 100" class="h-full w-full -rotate-90">

									<circle
										cx="50"
										cy="50"
										r="41"
										fill="none"
										stroke="#E1E7DB"
										stroke-width="8"
									/>

									{#if hasValue(analysis.leaf_coverage_pct)}

										<circle
											cx="50"
											cy="50"
											r="41"
											fill="none"
											stroke="#54734B"
											stroke-width="8"
											stroke-linecap="round"
											stroke-dasharray={`${percentage(analysis.leaf_coverage_pct) * 2.576} 257.6`}
										/>

									{/if}

								</svg>

								<div class="absolute inset-0 flex items-center justify-center text-xs font-semibold">
									{formatValue(analysis.leaf_coverage_pct, 1, '%')}
								</div>

							</div>

							<div class="min-w-0 flex-1">

								<h3 class="text-sm font-semibold">
									{t('Pflanzensegmentierung', 'Plant segmentation', 'Segmentimi i bimës')}
								</h3>

								<p class="mt-1 text-[11px] text-[#697368]">
									{t(
										'Erkannter Pflanzenanteil im Kamerabild',
										'Detected plant coverage in the camera image',
										'Pjesa e identifikuar e bimës në imazh'
									)}
								</p>

								<div class="mt-3 flex justify-between gap-3 text-xs">

									<span>
										{t('Größte Komponente', 'Largest component', 'Komponenti më i madh')}
									</span>

									<strong>
										{formatValue(analysis.largest_component_pct, 1, '%')}
									</strong>

								</div>

								<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E1E7DB]">

									<div
										class="h-full rounded-full bg-[#54734B]"
										style={`width: ${percentage(analysis.largest_component_pct)}%`}
									></div>

								</div>

								<p class="mt-2 text-[11px] text-[#697368]">
									{t('Kompaktheit', 'Compactness', 'Kompaktësia')}:
									{formatValue(analysis.compactness, 4)}
								</p>

							</div>

						</div>

						<!-- KALIBRIERUNG -->

						<div class="mt-5 flex items-center justify-between gap-4 border-t border-[#E5E8E0] pt-4">

							<div class="flex items-center gap-3">

								<div class="text-[#46613D]">
									{@render icon('diameter', 'h-7 w-7')}
								</div>

								<div>

									<p class="text-sm font-semibold">
										{t('Kalibrierung', 'Calibration', 'Kalibrimi')}
									</p>

									<p class="mt-1 text-[11px] text-[#697368]">
										{calibrated
											? formatValue(analysis.mm_per_px, 6, 'mm/px')
											: t(
												'Pixelbasierte Messung',
												'Pixel-based measurement',
												'Matje me pikselë'
											)}
									</p>

								</div>

							</div>

							<span class="rounded-full px-3 py-1 text-[11px]
								{calibrated
									? 'bg-[#E0EAD7] text-[#46613D]'
									: 'bg-[#F3E5CA] text-[#8A642E]'}"
							>
								{calibrated
									? t('Kalibriert', 'Calibrated', 'Kalibruar')
									: t('Nicht kalibriert', 'Not calibrated', 'Pa kalibrim')}
							</span>

						</div>

						<div class="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[10px] text-[#697368]">

							<span>
								{t('Linsenkorrektur', 'Lens correction', 'Korrigjimi i lentes')}:
								{analysis.lens_corrected == null
									? '–'
									: Number(analysis.lens_corrected) === 1
										? t('Aktiv', 'Active', 'Aktiv')
										: t('Inaktiv', 'Inactive', 'Joaktiv')}
							</span>

							<span>
								{t('Kalibrierungsstatus', 'Calibration status', 'Statusi i kalibrimit')}:
								{analysis.scale_status === 'marker_incomplete'
									? t('Marker unvollständig', 'Incomplete marker', 'Markues i paplotë')
									: analysis.scale_status ?? '–'}
							</span>

						</div>

						{#if analysis.quality_flags}

							<p class="mt-3 break-words text-xs text-[#8A642E]">
								{analysis.quality_flags}
							</p>

						{/if}

					</div>

				</details>

				<!-- ANALYSEINFORMATIONEN -->

				<details class="group rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] shadow-sm">

					<summary class="flex cursor-pointer list-none items-center justify-between px-5 py-4">

						<div class="flex items-center gap-3">

							<div class="text-[#46613D]">
								{@render icon('info', 'h-6 w-6')}
							</div>

							<span class="text-sm font-semibold">
								{t(
									'Analyseinformationen',
									'Analysis information',
									'Informacioni i analizës'
								)}
							</span>

						</div>

						<span class="transition-transform group-open:rotate-180">
							{@render icon('down')}
						</span>

					</summary>

					<div class="border-t border-[#E5E8E0] px-5 py-5">

						<h3 class="text-sm font-semibold">
							{t('Analyseprozess', 'Analysis process', 'Procesi i analizës')}
						</h3>

						<div class="relative mt-6">

							<div class="absolute left-[12.5%] right-[12.5%] top-5 h-px bg-[#D5DBD0]"></div>

							<div class="relative grid grid-cols-4 gap-2">

								{#each [
									{
										icon: 'camera',
										title: t('Bilderfassung', 'Image capture', 'Fotografimi'),
										value: shortDate(analysis.captured_at),
										available: analysis.captured_at != null
									},
									{
										icon: 'area',
										title: 'Computer Vision',
										value: analysis.pipeline_version
											? `v${analysis.pipeline_version}`
											: '–',
										available: hasValue(analysis.plant_pixels)
									},
									{
										icon: 'layers',
										title: t('Referenz', 'Reference', 'Referenca'),
										value: referenceStatus,
										available: Boolean(analysis.reference_approved_at)
									},
									{
										icon: 'heart',
										title: 'Health Score',
										value: formatValue(analysis.health_score, 1),
										available: hasValue(analysis.health_score)
									}
								] as stage}

									<div class="min-w-0 text-center">

										<div class="relative mx-auto flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#FCFCF9]
											{stage.available
												? 'bg-[#E0EAD7] text-[#46613D]'
												: 'bg-[#EFE6D7] text-[#8A642E]'}"
										>
											{@render icon(stage.icon)}
										</div>

										<p class="mt-3 break-words text-[11px] font-medium">
											{stage.title}
										</p>

										<p class="mt-1 break-words text-[10px] text-[#697368]">
											{stage.value}
										</p>

									</div>

								{/each}

							</div>

						</div>

						<div class="mt-6 grid grid-cols-2 gap-4 border-t border-[#E5E8E0] pt-4 sm:grid-cols-3">

							<div>

								<p class="text-[11px] text-[#697368]">
									Scoring-Version
								</p>

								<p class="mt-1 text-sm font-medium">
									{analysis.scoring_version ?? '–'}
								</p>

							</div>

							<div>

								<p class="text-[11px] text-[#697368]">
									Image ID
								</p>

								<p class="mt-1 text-sm font-medium">
									#{analysis.image_id}
								</p>

							</div>

							<div>

								<p class="text-[11px] text-[#697368]">
									{t('Referenzbilder', 'Reference images', 'Imazhe referuese')}
								</p>

								<p class="mt-1 text-sm font-medium">
									{formatValue(analysis.reference_image_count, 0)}
								</p>

							</div>

						</div>

						<div class="mt-5 flex items-center gap-2 border-t border-[#E5E8E0] pt-4 text-[11px] text-[#697368]">

							{@render icon('calendar', 'h-4 w-4')}

							<span>
								{t(
									'Letzte gespeicherte Analyse',
									'Last stored analysis',
									'Analiza e fundit e ruajtur'
								)}:
								{formatDate(analysis.computed_at ?? analysis.processed_at)}
							</span>

						</div>

					</div>

				</details>

			</div>

		{:else}

			<section class="rounded-xl border border-[#E0E4DB] bg-[#FCFCF9] py-24 text-center">

				<h2 class="text-base font-semibold">
					{t(
						'Keine Pflanzenanalyse vorhanden',
						'No plant analysis available',
						'Nuk ka analizë të bimës'
					)}
				</h2>

				<p class="mt-2 text-xs text-[#606B61]">
					{t(
						'Neue Analyseergebnisse werden automatisch angezeigt.',
						'New analysis results will appear automatically.',
						'Rezultatet e reja do të shfaqen automatikisht.'
					)}
				</p>

			</section>

		{/if}

	</main>

</div>

<!-- GROSSES PFLANZENFOTO -->

{#if expandedImage && imageAvailable(analysis?.file_path)}

	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-8"
		role="dialog"
		aria-modal="true"
		aria-label={t('Pflanzenfoto', 'Plant photograph', 'Fotografia e bimës')}
	>

		<button
			onclick={closeOverlay}
			class="absolute right-6 top-6 rounded-lg bg-white/15 p-3 text-white"
			aria-label={t('Schließen', 'Close', 'Mbyll')}
		>
			{@render icon('close', 'h-6 w-6')}
		</button>

		<button
			onclick={previousImage}
			disabled={selectedIndex <= 0}
			aria-label={t('Vorheriges Bild', 'Previous image', 'Imazhi i mëparshëm')}
			class="absolute left-6 top-1/2 rounded-full bg-white/15 p-4 text-white disabled:opacity-25"
		>
			{@render icon('left', 'h-6 w-6')}
		</button>

		<img
			src={analysis.file_path}
			alt={t('Pflanzenaufnahme', 'Plant photograph', 'Fotografia e bimës')}
			class="max-h-[85vh] max-w-full rounded-lg object-contain"
		/>

		<button
			onclick={nextImage}
			disabled={selectedIndex < 0 || selectedIndex >= history.length - 1}
			aria-label={t('Nächstes Bild', 'Next image', 'Imazhi tjetër')}
			class="absolute right-6 top-1/2 rounded-full bg-white/15 p-4 text-white disabled:opacity-25"
		>
			{@render icon('right', 'h-6 w-6')}
		</button>

		<div class="absolute bottom-5 rounded-lg bg-white/10 px-4 py-2 text-xs text-white">

			{formatDate(analysis.captured_at)}
			·
			{selectedIndex + 1} / {history.length}

		</div>

	</div>

{/if}

<!-- VERGRÖSSERTE DIAGRAMMANSICHT -->

{#if expandedChart}

	<div
		class="fixed inset-0 z-50 flex items-center justify-center bg-[#172117]/65 p-4 backdrop-blur-sm sm:p-8"
		role="dialog"
		aria-modal="true"
		aria-label={expandedChart.title}
	>

		<div class="max-h-[90vh] w-full max-w-[1150px] overflow-y-auto rounded-2xl border border-[#D5DBD0] bg-[#FCFCF9] shadow-2xl">

			<header class="flex items-start justify-between gap-4 border-b border-[#E0E4DB] px-6 py-5">

				<div class="flex items-center gap-3">

					<div class="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E4EBDF] text-[#46613D]">
						{@render icon(expandedChart.icon, 'h-7 w-7')}
					</div>

					<div>

						<h2 class="text-xl font-semibold">
							{expandedChart.title}
						</h2>

						<p class="mt-1 text-xs text-[#606B61]">
							{expandedChart.subtitle}
						</p>

					</div>

				</div>

				<button
					onclick={closeOverlay}
					aria-label={t('Schließen', 'Close', 'Mbyll')}
					class="rounded-lg border border-[#D5DBD0] p-2 hover:bg-[#E4EBDF]"
				>
					{@render icon('close')}
				</button>

			</header>

			<div class="p-5 sm:p-6">

				<!-- DIAGRAMMSTEUERUNG -->

				<div class="flex flex-wrap items-center justify-between gap-4">

					<div class="flex flex-wrap items-center gap-3">

						{#if activeChart === 'growth'}

							<select
								bind:value={growthMetric}
								onchange={() => hoveredId = null}
								aria-label={t('Messgröße', 'Measurement', 'Matja')}
								class="rounded-lg border border-[#D5DBD0] bg-white px-4 py-2 text-xs"
							>

								{#each growthMetrics as metric}

									<option
										value={metric.key}
										disabled={!chartRows.some(row => hasValue(row[metric.key]))}
									>

										{metric.label}

										{!chartRows.some(row => hasValue(row[metric.key]))
											? ` – ${t('Keine Daten', 'No data', 'Pa të dhëna')}`
											: ''}

									</option>

								{/each}

							</select>

						{/if}

						<button
							onclick={() => detailedScale = !detailedScale}
							aria-pressed={detailedScale}
							class="rounded-lg border border-[#D5DBD0] px-4 py-2 text-xs font-medium
							{detailedScale
								? 'bg-[#46613D] text-white'
								: 'bg-white text-[#46613D]'}"
						>
							{t('Detailskala', 'Detailed scale', 'Shkallë e detajuar')}
						</button>

					</div>

					<div class="flex rounded-lg border border-[#D5DBD0] bg-[#F0F2EC] p-1">

						{#each [
							{ value: 1, label: '24 h' },
							{ value: 7, label: t('7 Tage', '7 days', '7 ditë') },
							{ value: 30, label: t('30 Tage', '30 days', '30 ditë') },
							{ value: 0, label: t('Alle', 'All', 'Të gjitha') }
						] as option}

							<button
								onclick={() => {
									chartPeriod = option.value;
									hoveredId = null;
								}}
								aria-pressed={chartPeriod === option.value}
								class="rounded-md px-4 py-2 text-xs
								{chartPeriod === option.value
									? 'bg-[#46613D] text-white'
									: 'text-[#606B61]'}"
							>
								{option.label}
							</button>

						{/each}

					</div>

				</div>

				<p class="mt-3 text-[11px] text-[#697368]">
					{t(
						'Zeitraum relativ zur neuesten verfügbaren Aufnahme. Maximal 100 gespeicherte Aufnahmen.',
						'Period relative to the latest available image. Up to 100 stored images.',
						'Periudha në raport me imazhin më të fundit. Deri në 100 imazhe.'
					)}
				</p>

				<!-- STATISTIK -->

				{#if statistics}

					<div class="mt-5 grid grid-cols-2 gap-4 rounded-xl border border-[#D5DBD0] bg-[#F2F4EE] p-4 md:grid-cols-4 md:divide-x md:divide-[#D5DBD0]">

						{#each [
							{
								label: t('Letzter Messwert', 'Latest value', 'Vlera e fundit'),
								value: statistics.latest
							},
							{
								label: 'Minimum',
								value: statistics.min
							},
							{
								label: 'Maximum',
								value: statistics.max
							},
							{
								label: t('Durchschnitt', 'Average', 'Mesatarja'),
								value: statistics.average
							}
						] as stat}

							<div class="px-3">

								<p class="text-xs text-[#606B61]">
									{stat.label}
								</p>

								<p class="mt-2 text-xl font-semibold tracking-tight">
									{formatValue(stat.value, expandedChart.digits, expandedChart.unit)}
								</p>

							</div>

						{/each}

					</div>

				{/if}

				<!-- GROSSES DIAGRAMM -->

				<div class="mt-6">

					{@render renderChart(expandedChart, expandedRows, true)}

				</div>

				{#if detailedScale}

					<p class="mt-2 text-center text-[11px] text-[#8A642E]">

						{t('Vergrößerte Skala', 'Detailed scale', 'Shkallë e detajuar')}:
						{formatValue(chartBounds(expandedChart, expandedRows, true).min, 2)}
						–
						{formatValue(chartBounds(expandedChart, expandedRows, true).max, 2)}

					</p>

				{/if}

				<!-- DATENREIHEN -->

				{#if activeChart === 'subscores'}

					<div class="mt-5 flex flex-wrap justify-center gap-3">

						{#each subscores as series}

							<button
								onclick={() => toggleSeries(series.key)}
								aria-pressed={!hiddenSeries.includes(series.key)}
								class="flex items-center gap-2 rounded-lg border border-[#D5DBD0] px-3 py-2 text-xs
								{hiddenSeries.includes(series.key)
									? 'opacity-40 line-through'
									: 'bg-[#EDF0E8]'}"
							>

								<span
									class="h-2 w-2 rounded-full"
									style={`background-color: ${series.color}`}
								></span>

								{series.label}

							</button>

						{/each}

					</div>

				{/if}

				<!-- MESSPUNKT -->

				<div class="mt-6 rounded-xl border border-[#D5DBD0] bg-[#F2F4EE] p-4">

					<div class="flex flex-wrap items-center justify-between gap-4">

						<div>

							<h3 class="text-sm font-semibold">
								{t('Messpunkt untersuchen', 'Inspect measurement', 'Kontrollo matjen')}
							</h3>

							<p class="mt-1 text-xs text-[#606B61]">
								{t(
									'Wähle einen Punkt im Diagramm oder eine Aufnahme aus.',
									'Select a chart point or photograph.',
									'Zgjidh një pikë në grafik ose një fotografi.'
								)}
							</p>

						</div>

						<select
							value={hoveredId == null ? '' : String(hoveredId)}
							onchange={(event) => {
								const row = expandedRows.find(
									item => String(item.image_id) === event.currentTarget.value
								);

								if (row) {
									hoveredId = row.image_id;
									selectImage(row.image_id);

								} else {
									hoveredId = null;
								}
							}}
							aria-label={t('Aufnahme auswählen', 'Select image', 'Zgjidh imazhin')}
							class="max-w-full rounded-lg border border-[#D5DBD0] bg-white px-3 py-2 text-xs"
						>

							<option value="">
								{t('Aufnahme auswählen', 'Select image', 'Zgjidh imazhin')}
							</option>

							{#each expandedRows as row}

								<option value={String(row.image_id)}>
									{formatDate(row.captured_at)}
								</option>

							{/each}

						</select>

					</div>

					{#if hoveredRow}

						<div class="mt-4 flex flex-wrap items-center gap-5 border-t border-[#D5DBD0] pt-4">

							{#if imageAvailable(hoveredRow.file_path)}

								<img
									src={hoveredRow.file_path}
									alt={t('Ausgewählte Pflanzenaufnahme', 'Selected plant image', 'Imazhi i zgjedhur')}
									class="h-24 w-28 rounded-lg bg-[#E2E6DD] object-contain"
								/>

							{/if}

							<div class="min-w-0 flex-1">

								<p class="text-xs font-semibold">
									{formatDate(hoveredRow.captured_at)}
								</p>

								<div class="mt-3 flex flex-wrap gap-x-8 gap-y-3">

									{#each expandedChart.series as series}

										<div>

											<div class="flex items-center gap-2">

												<span
													class="h-2 w-2 rounded-full"
													style={`background-color: ${series.color}`}
												></span>

												<span class="text-xs text-[#606B61]">
													{series.label}
												</span>

											</div>

											<p class="mt-1 text-lg font-semibold">
												{formatValue(
													hoveredRow[series.key],
													expandedChart.digits,
													expandedChart.unit
												)}
											</p>

										</div>

									{/each}

								</div>

							</div>

						</div>

					{/if}

				</div>

			</div>

		</div>

	</div>

{/if}