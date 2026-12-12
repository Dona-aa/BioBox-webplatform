<script>
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import AppHeader from '$lib/components/AppHeader.svelte';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { data } = $props();

	const testMode = true;

	let status = $derived(data.status);
	let latest = $derived(data.latest);
	let schedules = $derived(data.schedules ?? []);
	let commands = $derived(data.commands ?? []);

	let currentTime = $state(Date.now());
	let lastRefresh = $state(null);

	let updating = $state(false);
	let sending = $state(false);
	let savingTarget = $state(false);
	let savingSchedule = $state(false);
	let savingEstop = $state(false);
	let refreshError = $state(false);

	let commandMessage = $state('');
	let commandError = $state(false);

	let estopMessage = $state('');
	let estopError = $state(false);
	let requestedEstop = $state(null);

	let requestedMode = $state(null);

	let requestedPower = $state({
		light: null,
		fan: null,
		heater: null
	});

	let requestedDuration = $state({
		water: 30,
		nutrient: 10
	});

	let selectedMode = $derived(requestedMode ?? status?.mode);
	let isManual = $derived(selectedMode === 'MANUAL');
	let isAuto = $derived(selectedMode === 'AUTO');

	let softwareEstop = $derived(
		requestedEstop ?? status?.software_estop_active === true
	);

	let hardwareEstop = $derived(
		status?.hardware_estop_active === true
	);

	let emergencyActive = $derived(
		softwareEstop || hardwareEstop
	);

	let estopStatusKnown = $derived(
		status?.device_id === 'biobox-sim-01' &&
		typeof status?.software_estop_active === 'boolean' &&
		!data.connectionError &&
		!refreshError
	);

	let isOnline = $derived(
		!data.connectionError &&
		!refreshError &&
		isFresh(status?.reported_at)
	);

	let manualAvailable = $derived(
		testMode &&
		estopStatusKnown &&
		isManual &&
		!emergencyActive &&
		!sending &&
		!savingEstop
	);

	let refreshAge = $derived(
		lastRefresh === null
			? null
			: Math.max(0, Math.floor((currentTime - lastRefresh) / 1000))
	);

	// SPRACHEN UND FORMATIERUNG

	function t(de, en, sq) {
		if (getLocale() === 'en') return en;
		if (getLocale() === 'sq') return sq;
		return de;
	}

	function locale() {
		if (getLocale() === 'en') return 'en-GB';
		if (getLocale() === 'sq') return 'sq-AL';
		return 'de-DE';
	}

	function valid(value) {
		return value !== null &&
			value !== undefined &&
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

	function formatTime(value) {
		if (!value) return '–';

		return new Date(value).toLocaleTimeString(locale(), {
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
			hour12: false
		});
	}

	function formatDateTime(value) {
		if (!value) return '–';

		const date = new Date(value);

		return `${date.toLocaleDateString(locale(), {
			day: '2-digit',
			month: '2-digit',
			year: 'numeric'
		})} · ${formatTime(value)}`;
	}

	function isFresh(value) {
		if (!value) return false;

		const age = currentTime - new Date(value).getTime();

		return age >= 0 && age <= 120000;
	}

	// SOFTWARE NOT-AUS

	async function toggleEmergencyStop() {
		if (!testMode || savingEstop || sending || !estopStatusKnown) return;

		estopMessage = '';
		estopError = false;

		if (hardwareEstop && softwareEstop) {
			estopError = true;
			estopMessage = t(
				'Der Hardware-Not-Aus ist weiterhin aktiv.',
				'The hardware emergency stop is still active.',
				'Ndalimi emergjent i pajisjes është ende aktiv.'
			);

			return;
		}

		const activate = !softwareEstop;

		const confirmed = window.confirm(
			activate
				? t(
					'Software Not-Aus aktivieren? Alle manuellen Steuerungsbefehle und Moduswechsel werden im Testmodus gesperrt.',
					'Activate the software emergency stop? Manual control commands and mode changes will be blocked in test mode.',
					'Aktivizo ndalimin emergjent të softuerit? Komandat manuale dhe ndryshimet e modalitetit do të bllokohen.'
				)
				: t(
					'Software Not-Aus wirklich aufheben? Dadurch werden Steuerungsbefehle im Testmodus wieder erlaubt.',
					'Release the software emergency stop? Test control commands will be allowed again.',
					'Çaktivizo ndalimin emergjent të softuerit? Komandat testuese do të lejohen përsëri.'
				)
		);

		if (!confirmed) return;

		savingEstop = true;
		commandMessage = '';

		try {
			const response = await fetch('/api/v1/actuators/command', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					component: 'estop',
					action: activate ? 'activate' : 'deactivate'
				})
			});

			const result = await response.json();

			if (result.code === 'HARDWARE_ESTOP_ACTIVE') {
				estopError = true;
				estopMessage = t(
					'Der Hardware-Not-Aus kann nicht über die Website aufgehoben werden.',
					'The hardware emergency stop cannot be released through the website.',
					'Ndalimi emergjent i pajisjes nuk mund të çaktivizohet nga faqja.'
				);

				await invalidateAll();

				return;
			}

			if (
				!response.ok ||
				result.test_only !== true ||
				typeof result.software_estop_active !== 'boolean'
			) {
				throw new Error(result.error ?? 'Not-Aus fehlgeschlagen');
			}

			requestedEstop = result.software_estop_active;

			// Alte manuelle Sollwerte zurücksetzen
			if (activate) {
				requestedPower = {
					light: null,
					fan: null,
					heater: null
				};

				requestedMode = null;
			}

			await invalidateAll();

			if (status?.software_estop_active === requestedEstop) {
				requestedEstop = null;
			}

			estopMessage = activate
				? t(
					'Software Not-Aus aktiv. Teststeuerung gesperrt.',
					'Software emergency stop active. Test controls locked.',
					'Ndalimi emergjent aktiv. Kontrolli testues është bllokuar.'
				)
				: t(
					'Software Not-Aus aufgehoben. Teststeuerung wieder verfügbar.',
					'Software emergency stop released. Test controls available again.',
					'Ndalimi emergjent u çaktivizua. Kontrolli testues është përsëri i disponueshëm.'
				);

		} catch (error) {
			console.error(error);

			estopError = true;
			estopMessage = t(
				'Software Not-Aus konnte nicht geändert werden. Bitte aktualisiere den Status.',
				'Software emergency stop could not be changed. Please refresh the status.',
				'Ndalimi emergjent nuk mund të ndryshohej. Përditëso statusin.'
			);

			refreshError = true;

		} finally {
			savingEstop = false;
		}
	}

	// AKTOREN

	let actuators = $derived([
		{
			id: 'light',
			name: t('Beleuchtung', 'Lighting', 'Ndriçimi'),
			icon: 'sun',
			label: t('Leistung', 'Power', 'Fuqia'),
			value: status?.led_duty_pct,
			details: [
				{
					icon: 'sun',
					label: t('Aktuell', 'Current', 'Aktualisht'),
					value: formatValue(status?.led_duty_pct, '%', 0)
				},
				{
					icon: 'leaf',
					label: t('DLI heute', 'DLI today', 'DLI sot'),
					value: formatValue(latest?.dli_est_mol, 'mol/m²·d')
				}
			]
		},
		{
			id: 'fan',
			name: t('Lüftung', 'Ventilation', 'Ventilimi'),
			icon: 'fan',
			label: t('Drehzahl', 'Speed', 'Shpejtësia'),
			value: status?.fan_duty_pct,
			details: [
				{
					icon: 'fan',
					label: t('Aktuell', 'Current', 'Aktualisht'),
					value: formatValue(status?.fan_duty_pct, '%', 0)
				},
				{
					icon: 'wind',
					label: '',
					value: formatValue(status?.fan_rpm, 'rpm', 0)
				}
			]
		},
		{
			id: 'heater',
			name: t('Heizung', 'Heating', 'Ngrohja'),
			icon: 'temperature',
			label: t('Leistung', 'Power', 'Fuqia'),
			value: status?.heater_duty_pct,
			details: [
				{
					icon: 'temperature',
					label: t('Luft', 'Air', 'Ajri'),
					value: formatValue(latest?.air_temp_c, '°C')
				},
				{
					icon: 'plate',
					label: t('Heizplatte', 'Heating plate', 'Pllaka'),
					value: formatValue(status?.plate_temp_c, '°C')
				}
			]
		}
	]);

	let pumps = $derived([
		{
			id: 'water',
			name: t('Bewässerung', 'Irrigation', 'Ujitja'),
			icon: 'drop',
			button: t('Starten', 'Start', 'Fillo'),
			detailIcon: 'soil',
			detailLabel: t('Bodenfeuchte', 'Soil moisture', 'Lagështia e tokës'),
			detailValue: formatValue(latest?.soil_moisture_pct, '%')
		},
		{
			id: 'nutrient',
			name: t('Nährstoffe', 'Nutrients', 'Lëndët ushqyese'),
			icon: 'flask',
			button: t('Dosieren', 'Dose', 'Dozo'),
			detailIcon: 'calendar',
			detailLabel: t('Letzte Dosierung', 'Last dosing', 'Dozimi i fundit'),
			detailValue: '–'
		}
	]);

	const durations = [1, 5, 10, 15, 20, 30, 45, 60];

	function getPower(actuator) {
		return requestedPower[actuator.id] ??
			(valid(actuator.value) ? Number(actuator.value) : 0);
	}

	function isActive(value) {
		return valid(value) && Number(value) > 0;
	}

	async function toggleActuator(actuator) {
		if (!manualAvailable) return;

		const active = isActive(getPower(actuator));
		const action = active ? 'off' : 'on';

		const success = await sendCommand(actuator.id, action);

		if (success) {
			requestedPower[actuator.id] = active ? 0 : 50;
		}
	}

	function previewPower(actuator, event) {
		requestedPower[actuator.id] = Number(event.currentTarget.value);
	}

	async function changePower(actuator) {
		if (!manualAvailable) return;

		await sendCommand(
			actuator.id,
			'set_power',
			getPower(actuator)
		);
	}

	async function startPump(pump) {
		if (!manualAvailable) return;

		await sendCommand(
			pump.id,
			'start',
			Number(requestedDuration[pump.id])
		);
	}

	// ZIELWERTE

	let targets = $derived([
		{
			field: 'air_temp_target_c',
			icon: 'temperature',
			label: t('Lufttemperatur', 'Air temperature', 'Temperatura e ajrit'),
			value: data.targets?.air_temp_target_c,
			unit: '°C',
			min: 20,
			max: 28,
			step: 0.5,
			range: '(20 – 28 °C)'
		},
		{
			field: 'air_humidity_target_pct',
			icon: 'drop',
			label: t('Luftfeuchtigkeit', 'Air humidity', 'Lagështia e ajrit'),
			value: data.targets?.air_humidity_target_pct,
			unit: '%',
			min: 50,
			max: 70,
			step: 1,
			range: '(50 – 70 %)'
		},
		{
			field: 'soil_moisture_target_pct',
			icon: 'soil',
			label: t('Bodenfeuchte', 'Soil moisture', 'Lagështia e tokës'),
			value: data.targets?.soil_moisture_target_pct,
			unit: '%',
			min: 30,
			max: 60,
			step: 1,
			range: '(30 – 60 %)'
		},
		{
			field: 'dli_target_mol',
			icon: 'leaf',
			label: t('DLI-Tagesziel', 'Daily DLI target', 'Objektivi ditor DLI'),
			value: data.targets?.dli_target_mol,
			unit: 'mol/m²·d',
			min: 16,
			max: 20,
			step: 0.5,
			range: '(16 – 20)'
		}
	]);

	async function changeTarget(target, direction) {
		if (!testMode || savingTarget || !valid(target.value)) return;

		const value = Number(target.value) + target.step * direction;

		if (value < target.min || value > target.max) return;

		savingTarget = true;

		try {
			const response = await fetch('/api/v1/control-targets', {
				method: 'PATCH',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					field: target.field,
					value
				})
			});

			const result = await response.json();

			if (!response.ok || result.test_only !== true) {
				throw new Error('Speichern fehlgeschlagen');
			}

			await invalidateAll();

			commandError = false;
			commandMessage = t(
				'Zielwert wurde gespeichert.',
				'Target value saved.',
				'Vlera e synuar u ruajt.'
			);

		} catch (error) {
			console.error(error);

			commandError = true;
			commandMessage = t(
				'Zielwert konnte nicht gespeichert werden.',
				'Target value could not be saved.',
				'Vlera e synuar nuk mund të ruhej.'
			);

		} finally {
			savingTarget = false;
		}
	}

	// ZEITPLÄNE

	let showScheduleForm = $state(false);
	let showSavedSchedules = $state(false);
	let editingScheduleId = $state(null);

	let scheduleComponent = $state('light');
	let scheduleStart = $state('06:00');
	let scheduleDuration = $state(12);
	let schedulePower = $state(80);

	let scheduleError = $state('');
	let scheduleFeedback = $state('');
	let scheduleFeedbackError = $state(false);
	let activationErrorId = $state(null);

	let scheduleRows = $derived([
		{
			id: 'light',
			icon: 'sun',
			label: t('Beleuchtung', 'Lighting', 'Ndriçimi')
		},
		{
			id: 'water',
			icon: 'drop',
			label: t('Bewässerung', 'Irrigation', 'Ujitja')
		},
		{
			id: 'nutrient',
			icon: 'flask',
			label: t('Nährstoffe', 'Nutrients', 'Lëndët ushqyese')
		}
	]);

	const scheduleHours = [
		'00:00',
		'04:00',
		'08:00',
		'12:00',
		'16:00',
		'20:00',
		'24:00'
	];

	// ZEITPLANKONFLIKTE

	function getIntervals(startTime, duration) {
		const [hours, minutes, seconds = 0] =
			startTime.split(':').map(Number);

		const start = hours * 3600 + minutes * 60 + seconds;
		const end = start + Number(duration);

		if (end <= 86400) {
			return [[start, end]];
		}

		return [
			[start, 86400],
			[0, end - 86400]
		];
	}

	function findScheduleConflict(
		component,
		startTime,
		duration,
		excludeId = null
	) {
		if (
			!startTime ||
			!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(startTime) ||
			!Number.isFinite(duration) ||
			duration <= 0 ||
			duration > 86400
		) {
			return null;
		}

		const newIntervals = getIntervals(startTime, duration);

		return schedules.find(schedule => {
			if (
				schedule.component !== component ||
				Number(schedule.is_active) !== 1 ||
				Number(schedule.id) === excludeId
			) {
				return false;
			}

			const existingIntervals = getIntervals(
				schedule.start_time,
				schedule.duration_seconds
			);

			return newIntervals.some(([startA, endA]) =>
				existingIntervals.some(([startB, endB]) =>
					startA < endB && startB < endA
				)
			);
		}) ?? null;
	}

	let scheduleSeconds = $derived(
		scheduleComponent === 'light'
			? Math.round(Number(scheduleDuration) * 3600)
			: Number(scheduleDuration)
	);

	let liveConflict = $derived.by(() => {
		if (!showScheduleForm) return null;

		if (editingScheduleId !== null) {
			const existing = schedules.find(
				schedule => Number(schedule.id) === editingScheduleId
			);

			if (existing && Number(existing.is_active) !== 1) {
				return null;
			}
		}

		return findScheduleConflict(
			scheduleComponent,
			scheduleStart,
			scheduleSeconds,
			editingScheduleId
		);
	});

	function formatScheduleEnd(schedule) {
		const [hours, minutes, seconds = 0] =
			schedule.start_time.split(':').map(Number);

		const end = (
			hours * 3600 +
			minutes * 60 +
			seconds +
			Number(schedule.duration_seconds)
		) % 86400;

		return (
			String(Math.floor(end / 3600)).padStart(2, '0') +
			':' +
			String(Math.floor(end % 3600 / 60)).padStart(2, '0') +
			(end % 60
				? ':' + String(end % 60).padStart(2, '0')
				: '')
		);
	}

	function conflictMessage(schedule) {
		const name = componentName(schedule.component);
		const start = schedule.start_time.slice(0, 5);
		const end = formatScheduleEnd(schedule);

		if (Number(schedule.duration_seconds) === 86400) {
			return t(
				`${name} ist bereits ganztägig eingeplant.`,
				`${name} is already scheduled for the entire day.`,
				`${name} është planifikuar për tërë ditën.`
			);
		}

		return t(
			`${name} ist bereits von ${start} bis ${end} Uhr eingeplant.`,
			`${name} is already scheduled from ${start} to ${end}.`,
			`${name} është planifikuar tashmë nga ${start} deri në ${end}.`
		);
	}

	function clearScheduleError() {
		scheduleError = '';
	}

	function showScheduleFeedback(message, error = false, id = null) {
		scheduleFeedback = message;
		scheduleFeedbackError = error;
		activationErrorId = id;
	}

	function clearScheduleFeedback() {
		scheduleFeedback = '';
		scheduleFeedbackError = false;
		activationErrorId = null;
	}

	function toggleSavedSchedules() {
		showSavedSchedules = !showSavedSchedules;
	}

	function openScheduleForm() {
		clearScheduleError();
		clearScheduleFeedback();

		editingScheduleId = null;
		scheduleComponent = 'light';
		scheduleStart = '06:00';
		scheduleDuration = 12;
		schedulePower = 80;
		showScheduleForm = true;
	}

	function closeScheduleForm() {
		clearScheduleError();

		showScheduleForm = false;
		editingScheduleId = null;
	}

	function editSchedule(schedule) {
		clearScheduleError();
		clearScheduleFeedback();

		editingScheduleId = Number(schedule.id);
		scheduleComponent = schedule.component;
		scheduleStart = schedule.start_time.slice(0, 5);

		if (schedule.component === 'light') {
			scheduleDuration = Number(schedule.duration_seconds) / 3600;
			schedulePower = Number(schedule.power_pct);
		} else {
			scheduleDuration = Number(schedule.duration_seconds);
			schedulePower = 80;
		}

		showScheduleForm = true;
	}

	function changeScheduleComponent(event) {
		clearScheduleError();

		if (event.currentTarget.value === 'light') {
			scheduleDuration = 12;
		} else {
			scheduleDuration = 10;
		}
	}

	// ZEITPLAN ERSTELLEN ODER BEARBEITEN

	async function saveSchedule(event) {
		event.preventDefault();

		if (!testMode || savingSchedule || liveConflict) return;

		savingSchedule = true;
		clearScheduleError();
		clearScheduleFeedback();

		const method = editingScheduleId !== null
			? 'PATCH'
			: 'POST';

		try {
			const response = await fetch('/api/v1/control-schedules', {
				method: method,
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					id: editingScheduleId,
					component: scheduleComponent,
					start_time: scheduleStart,
					duration_seconds: scheduleSeconds,
					power_pct: scheduleComponent === 'light'
						? schedulePower
						: null
				})
			});

			const result = await response.json();

			if (result.code === 'SCHEDULE_CONFLICT') {
				await invalidateAll();

				scheduleError = t(
					'Dieser Zeitraum überschneidet sich mit einem aktiven Zeitplan.',
					'This period overlaps with an active schedule.',
					'Kjo periudhë mbivendoset me një orar aktiv.'
				);

				return;
			}

			if (!response.ok || result.test_only !== true) {
				throw new Error(result.error ?? 'Speichern fehlgeschlagen');
			}

			await invalidateAll();

			closeScheduleForm();

			showScheduleFeedback(
				t(
					'Zeitplan wurde gespeichert.',
					'Schedule saved.',
					'Orari u ruajt.'
				)
			);

		} catch (error) {
			console.error(error);

			scheduleError = t(
				'Zeitplan konnte nicht gespeichert werden.',
				'Schedule could not be saved.',
				'Orari nuk mund të ruhej.'
			);

		} finally {
			savingSchedule = false;
		}
	}

	// ZEITPLAN AKTIVIEREN ODER DEAKTIVIEREN

	async function toggleSchedule(schedule) {
		if (!testMode || savingSchedule) return;

		clearScheduleFeedback();

		const active = Number(schedule.is_active) !== 1;

		if (active) {
			const conflict = findScheduleConflict(
				schedule.component,
				schedule.start_time,
				Number(schedule.duration_seconds),
				Number(schedule.id)
			);

			if (conflict) {
				showScheduleFeedback(
					conflictMessage(conflict),
					true,
					Number(schedule.id)
				);

				return;
			}
		}

		savingSchedule = true;

		try {
			const response = await fetch('/api/v1/control-schedules', {
				method: 'PATCH',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					id: Number(schedule.id),
					action: 'toggle',
					is_active: active
				})
			});

			const result = await response.json();

			if (result.code === 'SCHEDULE_CONFLICT') {
				await invalidateAll();

				const conflict = schedules.find(
					item => Number(item.id) === Number(result.conflict_id)
				);

				showScheduleFeedback(
					conflict
						? conflictMessage(conflict)
						: t(
							'Aktivierung nicht möglich: Zeitplankonflikt.',
							'Activation failed: schedule conflict.',
							'Aktivizimi dështoi: konflikt i orarit.'
						),
					true,
					Number(schedule.id)
				);

				return;
			}

			if (!response.ok || result.test_only !== true) {
				throw new Error(result.error);
			}

			await invalidateAll();

			showScheduleFeedback(
				active
					? t(
						'Zeitplan wurde aktiviert.',
						'Schedule activated.',
						'Orari u aktivizua.'
					)
					: t(
						'Zeitplan wurde deaktiviert.',
						'Schedule deactivated.',
						'Orari u çaktivizua.'
					)
			);

		} catch (error) {
			console.error(error);

			showScheduleFeedback(
				t(
					'Status konnte nicht geändert werden.',
					'Status could not be changed.',
					'Statusi nuk mund të ndryshohej.'
				),
				true,
				Number(schedule.id)
			);

		} finally {
			savingSchedule = false;
		}
	}

	// ZEITPLAN LÖSCHEN

	async function deleteSchedule(schedule) {
		if (!testMode || savingSchedule) return;

		const confirmed = window.confirm(
			t(
				'Möchtest du diesen Zeitplan wirklich löschen?',
				'Do you really want to delete this schedule?',
				'A dëshiron ta fshish këtë orar?'
			)
		);

		if (!confirmed) return;

		clearScheduleFeedback();
		savingSchedule = true;

		try {
			const response = await fetch('/api/v1/control-schedules', {
				method: 'DELETE',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					id: Number(schedule.id)
				})
			});

			const result = await response.json();

			if (!response.ok || result.test_only !== true) {
				throw new Error(result.error);
			}

			await invalidateAll();

			if (editingScheduleId === Number(schedule.id)) {
				closeScheduleForm();
			}

			showScheduleFeedback(
				t(
					'Zeitplan wurde gelöscht.',
					'Schedule deleted.',
					'Orari u fshi.'
				)
			);

		} catch (error) {
			console.error(error);

			showScheduleFeedback(
				t(
					'Zeitplan konnte nicht gelöscht werden.',
					'Schedule could not be deleted.',
					'Orari nuk mund të fshihej.'
				),
				true,
				Number(schedule.id)
			);

		} finally {
			savingSchedule = false;
		}
	}

	// NAMEN DER KOMPONENTEN

	function componentName(component) {
		switch (component) {
			case 'light':
				return t('Beleuchtung', 'Lighting', 'Ndriçimi');

			case 'fan':
				return t('Lüftung', 'Ventilation', 'Ventilimi');

			case 'heater':
				return t('Heizung', 'Heating', 'Ngrohja');

			case 'water':
				return t('Bewässerung', 'Irrigation', 'Ujitja');

			case 'nutrient':
				return t('Nährstoffe', 'Nutrients', 'Lëndët ushqyese');

			case 'mode':
				return t('Betriebsmodus', 'Operating mode', 'Modaliteti');

			case 'estop':
				return t('Software Not-Aus', 'Software emergency stop', 'Ndalimi emergjent');

			default:
				return component;
		}
	}

	// POSITION AUF DER ZEITLEISTE

	function schedulePosition(schedule) {
		const parts = schedule.start_time.split(':');

		const seconds =
			Number(parts[0]) * 3600 +
			Number(parts[1]) * 60 +
			Number(parts[2] ?? 0);

		return seconds / 86400 * 100;
	}

	function scheduleWidth(schedule) {
		return Number(schedule.duration_seconds) / 86400 * 100;
	}

	function formatDuration(schedule) {
		if (schedule.component === 'light') {
			return formatValue(schedule.duration_seconds / 3600, 'h');
		}

		return schedule.duration_seconds + ' s';
	}

	// STEUERUNGSPROTOKOLL

	function commandLabel(command) {
		const name = componentName(command.component);

		if (command.component === 'estop') {
			if (command.action === 'activate') {
				return t(
					'Software Not-Aus aktiviert',
					'Software emergency stop activated',
					'Ndalimi emergjent u aktivizua'
				);
			}

			if (command.action === 'deactivate') {
				return t(
					'Software Not-Aus aufgehoben',
					'Software emergency stop released',
					'Ndalimi emergjent u çaktivizua'
				);
			}
		}

		switch (command.action) {
			case 'auto':
				return t(
					'Automatikmodus angefordert',
					'Automatic mode requested',
					'Modaliteti automatik u kërkua'
				);

			case 'manual':
				return t(
					'Manueller Modus angefordert',
					'Manual mode requested',
					'Modaliteti manual u kërkua'
				);

			case 'on':
				return name + ': ' + t(
					'Einschalten',
					'Switch on',
					'Aktivizo'
				);

			case 'off':
				return name + ': ' + t(
					'Ausschalten',
					'Switch off',
					'Çaktivizo'
				);

			case 'set_power':
				return name + ': ' + formatValue(command.value, '%', 0);

			case 'start':
				return name + ': ' + formatValue(command.value, 's', 0);

			default:
				return name + ': ' + command.action;
		}
	}

	function commandStatus(command) {
		if (
			command.component === 'estop' &&
			command.status === 'cancelled' &&
			['activate', 'deactivate'].includes(command.action)
		) {
			return t(
				'Software · Gespeichert',
				'Software · Saved',
				'Softuer · Ruajtur'
			);
		}

		switch (command.status) {
			case 'executed':
				return t('Ausgeführt', 'Executed', 'Ekzekutuar');

			case 'pending':
				return t('Ausstehend', 'Pending', 'Në pritje');

			case 'failed':
				return t('Fehlgeschlagen', 'Failed', 'Dështuar');

			case 'cancelled':
				return t(
					'Test · Nicht ausgeführt',
					'Test · Not executed',
					'Test · Pa ekzekutim'
				);

			case 'expired':
				return t('Abgelaufen', 'Expired', 'Skaduar');

			default:
				return command.status;
		}
	}

	function commandStatusColor(command) {
		if (command.status === 'executed') return 'text-success';
		if (command.status === 'failed') return 'text-danger';
		if (command.status === 'pending') return 'text-warning';

		if (
			command.component === 'estop' &&
			command.action === 'activate' &&
			command.status === 'cancelled'
		) {
			return 'text-danger';
		}

		return 'text-secondary-text';
	}

	function commandStatusIcon(command) {
		if (command.status === 'executed') return 'check';
		if (command.status === 'failed') return 'warning';
		if (command.status === 'pending') return 'clock';

		if (
			command.component === 'estop' &&
			command.action === 'activate'
		) {
			return 'warning';
		}

		if (
			command.component === 'estop' &&
			command.action === 'deactivate'
		) {
			return 'check';
		}

		return 'info';
	}

	// STATUS AKTUALISIEREN

	async function updateStatus() {
		if (
			updating ||
			sending ||
			savingTarget ||
			savingSchedule ||
			savingEstop
		) return;

		updating = true;

		try {
			await invalidateAll();

			refreshError = data.connectionError;

			if (!refreshError && status) {
				lastRefresh = Date.now();

				if (typeof status.software_estop_active === 'boolean') {
					requestedEstop = null;
				}
			}

		} catch (error) {
			refreshError = true;
			console.error(error);

		} finally {
			currentTime = Date.now();
			updating = false;
		}
	}

	// TESTBEFEHLE SENDEN

	async function sendCommand(component, action, value = null) {
		if (
			!testMode ||
			!estopStatusKnown ||
			sending ||
			savingEstop ||
			emergencyActive
		) return false;

		if (component !== 'mode' && !isManual) {
			return false;
		}

		sending = true;
		commandMessage = '';
		commandError = false;

		try {
			const response = await fetch('/api/v1/actuators/command', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					component,
					action,
					value
				})
			});

			const result = await response.json();

			if (result.code === 'ESTOP_ACTIVE') {
				await invalidateAll();

				estopError = true;
				estopMessage = t(
					'Not-Aus ist aktiv. Steuerung gesperrt.',
					'Emergency stop active. Controls locked.',
					'Ndalimi emergjent është aktiv. Kontrolli është bllokuar.'
				);

				return false;
			}

			if (
				!response.ok ||
				result.test_only !== true ||
				result.status !== 'cancelled'
			) {
				throw new Error(result.error ?? 'Testbefehl fehlgeschlagen');
			}

			await invalidateAll();

			commandMessage = t(
				'Testbefehl gespeichert. Keine Hardwareausführung.',
				'Test command saved. No hardware execution.',
				'Komanda testuese u ruajt. Pa ekzekutim në pajisje.'
			);

			return true;

		} catch (error) {
			commandError = true;

			commandMessage = t(
				'Befehl konnte nicht gespeichert oder aktualisiert werden.',
				'Command could not be saved or refreshed.',
				'Komanda nuk mund të ruhej ose përditësohej.'
			);

			console.error(error);

			return false;

		} finally {
			sending = false;
		}
	}

	async function changeMode(mode) {
		const success = await sendCommand('mode', mode);

		if (success) {
			requestedMode = mode === 'auto' ? 'AUTO' : 'MANUAL';
		}
	}

	onMount(() => {
		updateStatus();

		const clock = setInterval(() => {
			currentTime = Date.now();
		}, 1000);

		const refresh = setInterval(updateStatus, 5000);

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
		stroke-width="1.6"
		stroke-linecap="round"
		stroke-linejoin="round"
		class={size}
		aria-hidden="true"
	>
		{#if name === 'sun'}
			<circle cx="12" cy="12" r="4.5"/>
			<path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>

		{:else if name === 'fan'}
			<circle cx="12" cy="12" r="2"/>
			<path d="M12 10C5 10 5 3 9 3c4 0 5 4 3 7Z"/>
			<path d="M14 12c0-7 7-7 7-3 0 4-4 5-7 3Z"/>
			<path d="M12 14c7 0 7 7 3 7-4 0-5-4-3-7Z"/>
			<path d="M10 12c0 7-7 7-7 3 0-4 4-5 7-3Z"/>

		{:else if name === 'temperature'}
			<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z"/>
			<path d="M12 9v8"/>
			<path d="M17 6h3M17 10h3"/>

		{:else if name === 'drop'}
			<path d="M12 3C9 8 5 12 5 15a7 7 0 0 0 14 0c0-3-4-7-7-12Z"/>

		{:else if name === 'flask'}
			<path d="M9 3h6M10 3v7L4 19a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3"/>
			<path d="M7 15h10"/>

		{:else if name === 'soil'}
			<path d="M3 8c3-3 6 3 9 0s6 3 9 0M3 13c3-3 6 3 9 0s6 3 9 0M3 18c3-3 6 3 9 0s6 3 9 0"/>

		{:else if name === 'leaf'}
			<path d="M20 4c-9 0-15 4-15 11a5 5 0 0 0 5 5c7 0 11-6 10-16Z"/>
			<path d="M4 21 15 10"/>

		{:else if name === 'wind'}
			<path d="M3 8h12a3 3 0 1 0-3-3M3 12h17a2 2 0 1 1-2 2M3 16h9a3 3 0 1 1-3 3"/>

		{:else if name === 'plate'}
			<rect x="4" y="5" width="16" height="16" rx="2"/>
			<path d="M4 9h16M8 3v4M16 3v4"/>

		{:else if name === 'settings'}
			<path d="M4 6h16M4 12h16M4 18h16"/>
			<circle cx="8" cy="6" r="2" fill="currentColor"/>
			<circle cx="16" cy="12" r="2" fill="currentColor"/>
			<circle cx="10" cy="18" r="2" fill="currentColor"/>

		{:else if name === 'gear'}
			<path d="M10 2h4l.6 3 2 .9 2.6-1.5 2.8 2.8-1.5 2.6.9 2 2.6.6v4l-3 .6-.9 2 1.5 2.6-2.8 2.8-2.6-1.5-2 .9-.6 3h-4l-.6-3-2-.9-2.6 1.5-2.8-2.8 1.5-2.6-.9-2-3-.6v-4l2.6-.6.9-2L5.6 4.4l2.6 1.5 2-.9Z" transform="translate(1 0) scale(.84)"/>
			<circle cx="12" cy="12" r="3.2"/>

		{:else if name === 'hand'}
			<path d="M7 12V5a2 2 0 0 1 4 0v6M11 9V3a2 2 0 0 1 4 0v8M15 8a2 2 0 0 1 4 0v8a6 6 0 0 1-6 6h-2c-2 0-3-1-5-3l-3-5a2 2 0 0 1 3-2l3 3"/>

		{:else if name === 'warning'}
			<path d="m12 3 10 18H2L12 3Z"/>
			<path d="M12 9v5M12 17h.01"/>

		{:else if name === 'calendar'}
			<rect x="3" y="5" width="18" height="16" rx="2"/>
			<path d="M8 3v4M16 3v4M3 10h18"/>

		{:else if name === 'refresh'}
			<path d="M20 11a8 8 0 0 0-14-5L3 9"/>
			<path d="M3 3v6h6"/>
			<path d="M4 13a8 8 0 0 0 14 5l3-3"/>
			<path d="M21 21v-6h-6"/>

		{:else if name === 'info'}
			<circle cx="12" cy="12" r="9"/>
			<path d="M12 11v5M12 8h.01"/>

		{:else if name === 'list'}
			<path d="M9 5h12M9 12h12M9 19h12"/>
			<circle cx="4" cy="5" r="1" fill="currentColor"/>
			<circle cx="4" cy="12" r="1" fill="currentColor"/>
			<circle cx="4" cy="19" r="1" fill="currentColor"/>

		{:else if name === 'play'}
			<path d="m7 4 14 8-14 8Z" fill="currentColor" stroke="none"/>

		{:else if name === 'plus'}
			<path d="M12 5v14M5 12h14"/>

		{:else if name === 'minus'}
			<path d="M5 12h14"/>

		{:else if name === 'check'}
			<path d="m5 12 4 4 10-10"/>

		{:else if name === 'clock'}
			<circle cx="12" cy="12" r="9"/>
			<path d="M12 6v6l4 2"/>

		{:else if name === 'edit'}
			<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z"/>

		{:else if name === 'trash'}
			<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>

		{:else if name === 'chevron'}
			<path d="m6 9 6 6 6-6"/>

		{:else if name === 'close'}
			<path d="m6 6 12 12M18 6 6 18"/>

		{:else if name === 'lock'}
			<rect x="5" y="10" width="14" height="11" rx="2"/>
			<path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>

		{:else if name === 'unlock'}
			<rect x="5" y="10" width="14" height="11" rx="2"/>
			<path d="M8 10V7a4 4 0 0 1 8 0M12 14v3"/>
		{/if}
	</svg>
{/snippet}

<!-- SCHALTER -->

{#snippet toggle(active, disabled, action, label)}
	<button
		type="button"
		role="switch"
		aria-checked={active}
		aria-label={label}
		{disabled}
		onclick={action}
		class={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
			active ? 'bg-primary' : 'bg-[#D4D8D3]'
		} ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
	>
		<span
			class={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-all ${
				active ? 'left-[23px]' : 'left-[3px]'
			}`}
		></span>
	</button>
{/snippet}

<!-- LEISTUNGSREGLER -->

{#snippet slider(actuator)}
	<div class="relative flex h-7 items-center">
		<input
			type="range"
			min="0"
			max="100"
			step="1"
			value={getPower(actuator)}
			aria-label={actuator.name}
			disabled={!manualAvailable}
			oninput={(event) => previewPower(actuator, event)}
			onchange={() => changePower(actuator)}
			class="relative z-10 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
		/>
	</div>
{/snippet}

<svelte:head>
	<title>{t('Steuerung', 'Control', 'Kontrolli')} · BioBox</title>
</svelte:head>

<div class="min-h-screen bg-background px-6 py-6 font-sans text-primary-text sm:px-9">

	<AppHeader active="steuerung" />

	<main class="mx-auto max-w-[1600px] pb-6 pt-5">

		<!-- SEITENKOPF -->

		<div class="mb-5 flex flex-wrap items-center justify-between gap-4">

			<div>
				<h1 class="text-[28px] font-semibold leading-tight tracking-[-0.04em]">
					{t('Steuerung', 'Control', 'Kontrolli')}
				</h1>

				<p class="mt-1 text-[13px] text-secondary-text">
					{t(
						'Steuere deine BioBox manuell, definiere Zielwerte und Zeitpläne.',
						'Control your BioBox manually, define targets and schedules.',
						'Kontrollo BioBox manualisht, përcakto objektivat dhe oraret.'
					)}
				</p>
			</div>

			<div class="ml-auto flex flex-wrap items-center justify-end gap-4">

				<span class="rounded-md border border-border bg-surface px-2.5 py-1.5 text-[11px] font-medium text-secondary-text">
					{t('Testmodus', 'Test mode', 'Modaliteti testues')}
				</span>

				<div class="flex items-center gap-2 text-[12px]">

					<span class="text-secondary-text">
						{t('Letzter Status', 'Last status', 'Gjendja e fundit')}:
					</span>

					<span class="font-semibold tabular-nums">
						{formatDateTime(status?.reported_at)}
					</span>

				</div>

				<div class="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2.5">

					<div class="flex items-center gap-2">

						<span class={`h-2.5 w-2.5 rounded-full ${
							isOnline ? 'bg-success' : 'bg-inactive'
						}`}></span>

						<span class={`text-[13px] font-semibold ${
							isOnline ? 'text-success' : 'text-secondary-text'
						}`}>
							{isOnline ? 'Online' : 'Offline'}
						</span>

					</div>

					<div class="h-5 w-px bg-border"></div>

					<button
						type="button"
						onclick={updateStatus}
						disabled={updating || sending || savingTarget || savingSchedule || savingEstop}
						class="flex items-center gap-2 text-[13px] text-secondary-text hover:text-primary"
					>
						{@render icon(
							'refresh',
							`h-[17px] w-[17px] ${updating ? 'animate-spin' : ''}`
						)}

						{#if updating}
							{t('Aktualisierung...', 'Refreshing...', 'Duke përditësuar...')}

						{:else if refreshError || data.connectionError}
							{t('Aktualisierung fehlgeschlagen', 'Refresh failed', 'Përditësimi dështoi')}

						{:else if refreshAge === null}
							–

						{:else}
							{t(
								`Aktualisiert vor ${refreshAge} s`,
								`Updated ${refreshAge}s ago`,
								`Përditësuar para ${refreshAge} s`
							)}
						{/if}

					</button>

				</div>

			</div>

		</div>

		<!-- BEFEHLSRÜCKMELDUNG -->

		{#if commandMessage}

			<div
				role="status"
				class={`mb-4 flex items-center gap-2 rounded-lg border px-4 py-3 text-xs ${
					commandError
						? 'border-danger/30 bg-danger-light text-danger'
						: 'border-border bg-surface text-secondary-text'
				}`}
			>
				{@render icon(commandError ? 'warning' : 'info')}

				<span class="flex-1">
					{commandMessage}
				</span>

				<button
					type="button"
					onclick={() => commandMessage = ''}
					aria-label={t('Schließen', 'Close', 'Mbyll')}
				>
					{@render icon('close', 'h-4 w-4')}
				</button>
			</div>

		{/if}

		<!-- BETRIEBSMODUS -->

		<section class="rounded-lg border border-border bg-surface p-4">

			<div class="grid grid-cols-1 items-center gap-4 md:grid-cols-2 xl:grid-cols-[230px_1fr_1fr_0.85fr]">

				<div class="flex items-center gap-3 px-2">

					<span class="text-primary">
						{@render icon('settings', 'h-7 w-7')}
					</span>

					<h2 class="text-lg font-semibold">
						{t('Betriebsmodus', 'Operating mode', 'Modaliteti')}
					</h2>

				</div>

				<!-- AUTOMATISCH -->

				<button
					type="button"
					onclick={() => changeMode('auto')}
					disabled={!testMode || !estopStatusKnown || sending || savingEstop || emergencyActive || isAuto}
					aria-pressed={isAuto}
					class={`flex min-h-[76px] items-center gap-4 rounded-lg border px-5 py-3 text-left transition-colors ${
						isAuto
							? 'border-primary bg-accent-light'
							: 'border-border bg-surface hover:bg-surface-muted'
					} ${emergencyActive ? 'cursor-not-allowed opacity-50' : ''}`}
				>

					<span class={isAuto ? 'text-primary' : 'text-secondary-text'}>
						{@render icon('gear', 'h-8 w-8')}
					</span>

					<div>

						<p class="text-[16px] font-semibold">
							{t('Automatisch', 'Automatic', 'Automatik')}
						</p>

						<p class="mt-0.5 text-[12px] leading-4 text-secondary-text">
							{t(
								'Regelt Klima, Licht und Versorgung nach Zielwerten und Zeitplänen.',
								'Regulates climate, light and supply using targets and schedules.',
								'Rregullon klimën, dritën dhe furnizimin sipas objektivave dhe orareve.'
							)}
						</p>

					</div>

				</button>

				<!-- MANUELL -->

				<button
					type="button"
					onclick={() => changeMode('manual')}
					disabled={!testMode || !estopStatusKnown || sending || savingEstop || emergencyActive || isManual}
					aria-pressed={isManual}
					class={`flex min-h-[76px] items-center gap-4 rounded-lg border px-5 py-3 text-left transition-colors ${
						isManual
							? 'border-primary bg-accent-light'
							: 'border-border bg-surface hover:bg-surface-muted'
					} ${emergencyActive ? 'cursor-not-allowed opacity-50' : ''}`}
				>

					<span class={isManual ? 'text-primary' : 'text-secondary-text'}>
						{@render icon('hand', 'h-8 w-8')}
					</span>

					<div>

						<p class="text-[16px] font-semibold">
							{t('Manuell', 'Manual', 'Manual')}
						</p>

						<p class="mt-0.5 text-[12px] leading-4 text-secondary-text">
							{t(
								'Direkte Steuerung der Aktoren (überschreibt Automatik temporär).',
								'Direct actuator control (temporarily overrides automation).',
								'Kontroll i drejtpërdrejtë i aktuatorëve.'
							)}
						</p>

					</div>

				</button>

				<!-- SOFTWARE NOT-AUS -->

				<button
					type="button"
					onclick={toggleEmergencyStop}
					disabled={!testMode || !estopStatusKnown || savingEstop || sending || (hardwareEstop && softwareEstop)}
					aria-pressed={softwareEstop}
					class={`flex min-h-[76px] items-center gap-4 rounded-lg border px-5 py-3 text-left transition-colors disabled:cursor-not-allowed ${
						emergencyActive
							? 'border-danger bg-danger text-white'
							: 'border-danger/60 bg-danger-light text-danger hover:border-danger'
					}`}
				>

					{@render icon(
						emergencyActive ? 'lock' : 'warning',
						'h-8 w-8 shrink-0'
					)}

					<div>

						<p class="text-[16px] font-semibold">
							{savingEstop
								? t('Bitte warten...', 'Processing...', 'Duke përpunuar...')
								: softwareEstop
									? t('Not-Aus aufheben', 'Release stop', 'Çaktivizo ndalimin')
									: t('Not-Aus', 'Emergency stop', 'Ndalim emergjent')}
						</p>

						<p class="mt-0.5 text-[12px] leading-4">

							{#if hardwareEstop}
								{t(
									'Hardware-Not-Aus aktiv',
									'Hardware emergency stop active',
									'Ndalimi emergjent i pajisjes aktiv'
								)}

							{:else if softwareEstop}
								{t(
									'Software Not-Aus aktiv',
									'Software emergency stop active',
									'Ndalimi emergjent i softuerit aktiv'
								)}

							{:else if !estopStatusKnown}
								{t(
									'Softwarestatus nicht verfügbar',
									'Software status unavailable',
									'Statusi i softuerit nuk disponohet'
								)}

							{:else}
								{t(
									'Teststeuerung sperren',
									'Lock test controls',
									'Blloko kontrollin testues'
								)}
							{/if}

						</p>

					</div>

				</button>

			</div>

			<!-- NOT-AUS STATUS UND RÜCKMELDUNG -->

			{#if emergencyActive || !estopStatusKnown || estopMessage}

				<div
					role="status"
					class={`mt-4 flex items-start gap-3 rounded-lg border px-4 py-3 ${
						emergencyActive || estopError || !estopStatusKnown
							? 'border-danger/30 bg-danger-light text-danger'
							: 'border-border bg-accent-light text-primary'
					}`}
				>

					{@render icon(
						emergencyActive || !estopStatusKnown
							? 'lock'
							: estopError ? 'warning' : 'check',
						'h-5 w-5 shrink-0'
					)}

					<div class="flex-1">

						{#if emergencyActive}

							<p class="text-[13px] font-semibold">
								{t(
									'Steuerung gesperrt',
									'Controls locked',
									'Kontrolli i bllokuar'
								)}
							</p>

							<p class="mt-1 text-xs leading-5">
								{t(
									'Manuelle Aktorbefehle und Moduswechsel sind gesperrt. Es werden keine Hardwarebefehle ausgeführt.',
									'Manual actuator commands and mode changes are blocked. No hardware commands are executed.',
									'Komandat manuale dhe ndryshimet e modalitetit janë të bllokuara. Nuk ekzekutohen komanda në pajisje.'
								)}
							</p>

						{:else if !estopStatusKnown}

							<p class="text-[13px] font-semibold">
								{t(
									'Steuerungsstatus nicht verfügbar',
									'Control status unavailable',
									'Statusi i kontrollit nuk disponohet'
								)}
							</p>

							<p class="mt-1 text-xs">
								{t(
									'Die Steuerung bleibt bis zur erfolgreichen Aktualisierung gesperrt.',
									'Controls remain locked until a successful refresh.',
									'Kontrolli mbetet i bllokuar deri në përditësimin e suksesshëm.'
								)}
							</p>

						{/if}

						{#if estopMessage}

							<p class="text-xs leading-5 {emergencyActive || !estopStatusKnown ? 'mt-2' : ''}">
								{estopMessage}
							</p>

						{/if}

						<p class="mt-2 text-[11px] opacity-80">
							{t(
								'Testmodus · Keine physische Sicherheitsabschaltung.',
								'Test mode · No physical safety shutdown.',
								'Modaliteti testues · Pa ndërprerje fizike të sigurisë.'
							)}
						</p>

					</div>

					{#if estopMessage}

						<button
							type="button"
							onclick={() => {
								estopMessage = '';
								estopError = false;
							}}
							aria-label={t('Schließen', 'Close', 'Mbyll')}
						>
							{@render icon('close', 'h-4 w-4')}
						</button>

					{/if}

				</div>

			{/if}

		</section>

		<!-- AKTOREN -->

		<div class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">

			{#each actuators as actuator}

				<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-4">

					<div class="flex items-center gap-3">

						<span class={isActive(getPower(actuator)) ? 'text-primary' : 'text-secondary-text'}>
							{@render icon(actuator.icon, 'h-8 w-8')}
						</span>

						<h2 class="min-w-0 flex-1 text-[16px] font-semibold tracking-tight">
							{actuator.name}
						</h2>

						{@render toggle(
							isActive(getPower(actuator)),
							!manualAvailable,
							() => toggleActuator(actuator),
							actuator.name
						)}

					</div>

					<div class="mt-6 flex items-center justify-between gap-2 text-[13px]">

						<span>
							{actuator.label}

							<span class="text-[10px] text-secondary-text">
								({t('Soll', 'Target', 'Synimi')})
							</span>
						</span>

						<span class="font-semibold tabular-nums">

							{#if emergencyActive}

								<span class="flex items-center gap-1 text-xs text-danger">
									{@render icon('lock', 'h-4 w-4')}
									{t('Gesperrt', 'Locked', 'Bllokuar')}
								</span>

							{:else}

								{getPower(actuator)} %

							{/if}

						</span>

					</div>

					<div class="mt-3">
						{@render slider(actuator)}
					</div>

					<div class="mt-auto pt-5">

						<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-md bg-surface-muted/60 px-2.5 py-2.5">

							{#each actuator.details as detail}

								<div class="flex items-center gap-1.5 text-[10px]">

									<span class="text-secondary-text">
										{@render icon(detail.icon, 'h-4 w-4')}
									</span>

									{#if detail.label}

										<span class="text-secondary-text">
											{detail.label}:
										</span>

									{/if}

									<span class="font-medium tabular-nums">
										{detail.value}
									</span>

								</div>

							{/each}

						</div>

					</div>

				</section>

			{/each}

			<!-- BEWÄSSERUNG UND NÄHRSTOFFE -->

			{#each pumps as pump}

				<section class="flex min-w-0 flex-col rounded-lg border border-border bg-surface p-4">

					<div class="flex items-center gap-3">

						<span class="text-primary">
							{@render icon(pump.icon, 'h-8 w-8')}
						</span>

						<h2 class="text-[16px] font-semibold tracking-tight">
							{pump.name}
						</h2>

					</div>

					<div class="mt-5 flex items-center justify-between gap-2">

						<label for={`duration-${pump.id}`} class="text-[13px]">
							{t('Laufzeit', 'Duration', 'Kohëzgjatja')}
						</label>

						<select
							id={`duration-${pump.id}`}
							bind:value={requestedDuration[pump.id]}
							disabled={!manualAvailable}
							class="w-24 rounded-md border border-border bg-surface px-2.5 py-1.5 text-[13px] disabled:cursor-not-allowed"
						>
							{#each durations as duration}
								<option value={duration}>{duration} s</option>
							{/each}
						</select>

					</div>

					<button
						type="button"
						disabled={!manualAvailable}
						onclick={() => startPump(pump)}
						class={`mt-3 flex w-full items-center justify-center gap-2 rounded-md px-3 py-2.5 text-[13px] font-medium transition-colors disabled:cursor-not-allowed ${
							emergencyActive
								? 'bg-danger-light text-danger'
								: 'bg-primary text-white hover:bg-primary-hover disabled:bg-primary/45'
						}`}
					>

						{@render icon(
							emergencyActive ? 'lock' : 'play',
							'h-4 w-4'
						)}

						{emergencyActive
							? t('Gesperrt', 'Locked', 'Bllokuar')
							: pump.button}

					</button>

					<div class="mt-auto pt-3">

						<div class="flex flex-wrap items-center gap-2 rounded-md bg-surface-muted/60 px-2.5 py-2.5 text-[10px]">

							<span class="text-secondary-text">
								{@render icon(pump.detailIcon, 'h-4 w-4')}
							</span>

							<span class="text-secondary-text">
								{pump.detailLabel}:
							</span>

							<span class="font-medium tabular-nums">
								{pump.detailValue}
							</span>

						</div>

					</div>

				</section>

			{/each}

		</div>

		<!-- ZIELWERTE UND ZEITPLÄNE -->

		<div class="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[0.92fr_1.08fr]">

			<!-- ZIELWERTE -->

			<section class="rounded-lg border border-border bg-surface p-5">

				<div class="flex items-center justify-between gap-3">

					<div class="flex items-center gap-3">

						<span class="text-primary">
							{@render icon('gear', 'h-7 w-7')}
						</span>

						<h2 class="text-lg font-semibold">
							{t('Zielwerte', 'Targets', 'Objektivat')}

							<span class="font-normal">
								({t('Automatik', 'Automatic', 'Automatik')})
							</span>
						</h2>

					</div>

					<span
						class="text-secondary-text"
						title={t(
							'Testzielwerte – Hardware noch nicht angebunden.',
							'Test targets – hardware not connected yet.',
							'Objektiva testuese – pajisja ende nuk është lidhur.'
						)}
					>
						{@render icon('info', 'h-5 w-5')}
					</span>

				</div>

				<div class="mt-4 divide-y divide-border/60">

					{#each targets as target}

						<div class="grid grid-cols-[1fr_1fr] items-center gap-3 py-2 sm:grid-cols-[1fr_190px_125px]">

							<div class="flex items-center gap-3">

								<span class="shrink-0 text-secondary-text">
									{@render icon(target.icon, 'h-5 w-5')}
								</span>

								<span class="text-[13px]">
									{target.label}
								</span>

							</div>

							<div class="flex h-8 items-center overflow-hidden rounded-md border border-border">

								<button
									type="button"
									onclick={() => changeTarget(target, -1)}
									disabled={!testMode || savingTarget || !valid(target.value) || Number(target.value) <= target.min}
									aria-label={`${target.label} -`}
									class="flex h-full w-9 shrink-0 items-center justify-center border-r border-border text-secondary-text hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
								>
									{@render icon('minus', 'h-4 w-4')}
								</button>

								<span class="flex h-full flex-1 items-center justify-center whitespace-nowrap bg-surface-muted/40 px-2 text-[13px] font-semibold tabular-nums">
									{formatValue(target.value, target.unit)}
								</span>

								<button
									type="button"
									onclick={() => changeTarget(target, 1)}
									disabled={!testMode || savingTarget || !valid(target.value) || Number(target.value) >= target.max}
									aria-label={`${target.label} +`}
									class="flex h-full w-9 shrink-0 items-center justify-center border-l border-border text-secondary-text hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
								>
									{@render icon('plus', 'h-4 w-4')}
								</button>

							</div>

							<span class="hidden text-right text-[11px] text-secondary-text sm:block">
								{target.range}
							</span>

						</div>

					{/each}

				</div>

			</section>

			<!-- ZEITPLÄNE -->

			<section class="min-w-0 rounded-lg border border-border bg-surface p-5">

				<div class="flex flex-wrap items-center justify-between gap-3">

					<div class="flex items-center gap-3">

						<span class="text-primary">
							{@render icon('calendar', 'h-7 w-7')}
						</span>

						<h2 class="text-lg font-semibold">
							{t('Zeitpläne', 'Schedules', 'Oraret')}
						</h2>

					</div>

					<button
						type="button"
						onclick={openScheduleForm}
						disabled={!testMode || showScheduleForm || savingSchedule}
						class="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-[12px] font-medium text-white hover:bg-primary-hover disabled:opacity-50"
					>
						{@render icon('plus', 'h-4 w-4')}
						{t('Zeitplan erstellen', 'Create schedule', 'Krijo orar')}
					</button>

				</div>

				{#if emergencyActive}

					<div class="mt-3 flex items-center gap-2 rounded-md border border-danger/20 bg-danger-light px-3 py-2 text-[11px] text-danger">

						{@render icon('info', 'h-4 w-4 shrink-0')}

						{t(
							'Zeitpläne können weiterhin bearbeitet werden. Es erfolgt keine Hardwareausführung.',
							'Schedules can still be edited. No hardware execution takes place.',
							'Oraret mund të ndryshohen. Nuk ka ekzekutim në pajisje.'
						)}

					</div>

				{/if}

				<!-- RÜCKMELDUNG FÜR ZEITPLÄNE -->

				{#if scheduleFeedback && activationErrorId === null}

					<div
						role="status"
						class={`mt-3 flex items-center gap-2 rounded-md border px-3 py-2.5 text-xs ${
							scheduleFeedbackError
								? 'border-danger/30 bg-danger-light text-danger'
								: 'border-border bg-accent-light text-primary'
						}`}
					>

						{@render icon(
							scheduleFeedbackError ? 'warning' : 'check',
							'h-4 w-4 shrink-0'
						)}

						<span class="flex-1">
							{scheduleFeedback}
						</span>

						<button
							type="button"
							onclick={clearScheduleFeedback}
							aria-label={t('Schließen', 'Close', 'Mbyll')}
						>
							{@render icon('close', 'h-4 w-4')}
						</button>

					</div>

				{/if}

				<!-- ZEITPLAN FORMULAR -->

				{#if showScheduleForm}

					<form
						onsubmit={saveSchedule}
						class="mt-4 rounded-lg border border-border bg-surface-muted/40 p-4"
					>

						<h3 class="mb-3 text-sm font-semibold">

							{#if editingScheduleId === null}
								{t('Neuer Zeitplan', 'New schedule', 'Orar i ri')}
							{:else}
								{t('Zeitplan bearbeiten', 'Edit schedule', 'Ndrysho orarin')}
							{/if}

						</h3>

						<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">

							<label class="flex flex-col gap-1 text-xs">

								{t('Komponente', 'Component', 'Komponenti')}

								<select
									bind:value={scheduleComponent}
									onchange={changeScheduleComponent}
									disabled={savingSchedule}
									class="rounded-md border border-border bg-surface px-3 py-2 text-sm"
								>
									{#each scheduleRows as row}
										<option value={row.id}>
											{row.label}
										</option>
									{/each}
								</select>

							</label>

							<label class="flex flex-col gap-1 text-xs">

								{t('Startzeit', 'Start time', 'Koha e fillimit')}

								<input
									type="time"
									bind:value={scheduleStart}
									oninput={clearScheduleError}
									disabled={savingSchedule}
									required
									aria-invalid={Boolean(liveConflict)}
									class={`rounded-md border bg-surface px-3 py-2 text-sm ${
										liveConflict
											? 'border-danger'
											: 'border-border'
									}`}
								/>

							</label>

							<label class="flex flex-col gap-1 text-xs">

								{t('Laufzeit', 'Duration', 'Kohëzgjatja')}
								({scheduleComponent === 'light' ? 'h' : 's'})

								<input
									type="number"
									bind:value={scheduleDuration}
									oninput={clearScheduleError}
									min={scheduleComponent === 'light' ? 0.5 : 1}
									max={scheduleComponent === 'light' ? 24 : 60}
									step={scheduleComponent === 'light' ? 0.5 : 1}
									disabled={savingSchedule}
									required
									aria-invalid={Boolean(liveConflict)}
									class={`rounded-md border bg-surface px-3 py-2 text-sm ${
										liveConflict
											? 'border-danger'
											: 'border-border'
									}`}
								/>

							</label>

							{#if scheduleComponent === 'light'}

								<label class="flex flex-col gap-1 text-xs">

									{t('Leistung', 'Power', 'Fuqia')} (%)

									<input
										type="number"
										bind:value={schedulePower}
										oninput={clearScheduleError}
										min="1"
										max="100"
										step="1"
										disabled={savingSchedule}
										required
										class="rounded-md border border-border bg-surface px-3 py-2 text-sm"
									/>

								</label>

							{/if}

						</div>

						<!-- LIVE-KONFLIKTWARNUNG -->

						{#if liveConflict || scheduleError}

							<div
								role="alert"
								class="mt-4 flex items-start gap-3 rounded-md border border-danger/30 bg-danger-light px-3 py-3 text-danger"
							>

								<span class="mt-0.5 shrink-0">
									{@render icon('warning', 'h-5 w-5')}
								</span>

								<div class="flex-1">

									<p class="text-[12px] font-semibold">
										{liveConflict
											? t(
												'Zeitplankonflikt',
												'Schedule conflict',
												'Konflikt i orarit'
											)
											: t('Fehler', 'Error', 'Gabim')}
									</p>

									<p class="mt-1 text-[12px] leading-5">
										{liveConflict
											? conflictMessage(liveConflict)
											: scheduleError}
									</p>

									{#if liveConflict}

										<p class="mt-1 text-[11px]">
											{t(
												'Bitte wähle eine andere Startzeit oder Laufzeit.',
												'Please select a different start time or duration.',
												'Ju lutem zgjidhni një kohë fillimi ose kohëzgjatje tjetër.'
											)}
										</p>

									{/if}

								</div>

							</div>

						{/if}

						<p class="mt-3 text-[11px] text-secondary-text">
							{t(
								'Tägliche Wiederholung · Testmodus · Lokale Uhrzeit',
								'Daily repetition · Test mode · Local time',
								'Përsëritje ditore · Modaliteti testues · Ora lokale'
							)}
						</p>

						<div class="mt-4 flex justify-end gap-2">

							<button
								type="button"
								onclick={closeScheduleForm}
								disabled={savingSchedule}
								class="rounded-md border border-border px-4 py-2 text-xs hover:bg-surface disabled:opacity-50"
							>
								{t('Abbrechen', 'Cancel', 'Anulo')}
							</button>

							<button
								type="submit"
								disabled={savingSchedule || Boolean(liveConflict)}
								class="rounded-md bg-primary px-4 py-2 text-xs font-medium text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
							>
								{savingSchedule
									? t('Speichern...', 'Saving...', 'Duke ruajtur...')
									: t('Speichern', 'Save', 'Ruaj')}
							</button>

						</div>

					</form>

				{/if}

				<!-- ZEITLEISTE -->

				<div class="mt-5 overflow-x-auto">

					<div class="min-w-[430px]">

						<div class="ml-[140px] flex justify-between text-[11px] tabular-nums text-secondary-text">

							{#each scheduleHours as hour}
								<span>{hour}</span>
							{/each}

						</div>

						<div class="relative mt-3">

							<div class="absolute inset-y-0 left-[140px] right-0 grid grid-cols-12 divide-x divide-border/60 border border-border bg-surface-muted/20">

								{#each Array(12) as _}
									<div></div>
								{/each}

							</div>

							{#each scheduleRows as row}

								<div class="relative flex h-[33px] items-center">

									<div class="flex w-[140px] shrink-0 items-center gap-3">

										<span class="text-primary">
											{@render icon(row.icon, 'h-5 w-5')}
										</span>

										<span class="text-[12px] font-medium">
											{row.label}
										</span>

									</div>

									<div class="relative h-full flex-1 overflow-hidden border-b border-border/60">

										{#each schedules as schedule}

											{#if schedule.component === row.id && Number(schedule.is_active) === 1}

												<div
													class={`absolute top-2 h-[17px] rounded-sm ${
														liveConflict && Number(liveConflict.id) === Number(schedule.id)
															? 'bg-danger/50'
															: schedule.component === 'light'
																? 'bg-primary/40'
																: 'bg-primary'
													}`}
													style:left={`${schedulePosition(schedule)}%`}
													style:width={`${scheduleWidth(schedule)}%`}
													style:min-width="4px"
													title={`${row.label}: ${schedule.start_time.slice(0, 5)} · ${formatDuration(schedule)}`}
												></div>

												{#if schedulePosition(schedule) + scheduleWidth(schedule) > 100}

													<div
														class={`absolute left-0 top-2 h-[17px] rounded-sm ${
															liveConflict && Number(liveConflict.id) === Number(schedule.id)
																? 'bg-danger/50'
																: schedule.component === 'light'
																	? 'bg-primary/40'
																	: 'bg-primary'
														}`}
														style:width={`${schedulePosition(schedule) + scheduleWidth(schedule) - 100}%`}
														title={`${row.label}: ${schedule.start_time.slice(0, 5)} · ${formatDuration(schedule)}`}
													></div>

												{/if}

											{/if}

										{/each}

									</div>

								</div>

							{/each}

							{#if !schedules.some(schedule => Number(schedule.is_active) === 1)}

								<div class="pointer-events-none absolute inset-y-0 left-[140px] right-0 flex items-center justify-center">

									<span class="rounded-md bg-surface/90 px-3 py-1.5 text-[11px] text-secondary-text">
										{t(
											'Keine aktiven Zeitpläne',
											'No active schedules',
											'Nuk ka orare aktive'
										)}
									</span>

								</div>

							{/if}

						</div>

					</div>

				</div>

				<!-- LEGENDE -->

				<div class="mt-4 flex flex-wrap items-center justify-center gap-6 text-[11px] text-secondary-text">

					<div class="flex items-center gap-2">

						<span class="h-3.5 w-7 rounded-sm bg-primary/40"></span>

						{t(
							'Aktiv (geplant)',
							'Active (planned)',
							'Aktiv (planifikuar)'
						)}

					</div>

					<div class="flex items-center gap-2">

						<span class="h-4 w-1 rounded-full bg-primary"></span>

						{t(
							'Kurze geplante Laufzeit',
							'Short scheduled duration',
							'Kohëzgjatje e shkurtër e planifikuar'
						)}

					</div>

					{#if liveConflict}

						<div class="flex items-center gap-2 text-danger">

							<span class="h-3.5 w-7 rounded-sm bg-danger/50"></span>

							{t(
								'Zeitplankonflikt',
								'Schedule conflict',
								'Konflikt i orarit'
							)}

						</div>

					{/if}

				</div>

				<!-- GESPEICHERTE ZEITPLÄNE -->

				<div class="mt-4 border-t border-border pt-2">

					<button
						type="button"
						onclick={toggleSavedSchedules}
						aria-expanded={showSavedSchedules}
						aria-controls="saved-schedules"
						class="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-surface-muted/60"
					>

						<div class="flex items-center gap-2.5">

							<span class="text-secondary-text">
								{@render icon('list', 'h-[17px] w-[17px]')}
							</span>

							<span class="text-[13px] font-medium">
								{t(
									'Gespeicherte Zeitpläne',
									'Saved schedules',
									'Oraret e ruajtura'
								)}
							</span>

							<span class="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-secondary-text">
								{schedules.length}
							</span>

						</div>

						<span
							class={`text-secondary-text transition-transform duration-200 ${
								showSavedSchedules ? 'rotate-180' : ''
							}`}
						>
							{@render icon('chevron', 'h-[18px] w-[18px]')}
						</span>

					</button>

					<div id="saved-schedules" hidden={!showSavedSchedules}>

						{#if showSavedSchedules}

							<div class="mt-2 max-h-[280px] divide-y divide-border overflow-y-auto px-2">

								{#each schedules as schedule (schedule.id)}

									<div class="py-3">

										<div class="flex flex-wrap items-center justify-between gap-3">

											<div class="min-w-0 flex-1">

												<div class="flex items-center gap-2">

													<span
														class={`h-2 w-2 shrink-0 rounded-full ${
															Number(schedule.is_active) === 1
																? 'bg-success'
																: 'bg-inactive'
														}`}
													></span>

													<span class="text-[13px] font-medium">
														{componentName(schedule.component)}
													</span>

												</div>

												<div class="mt-1 flex flex-wrap items-center gap-2 pl-4 text-[11px] text-secondary-text">

													<span class="tabular-nums">
														{schedule.start_time.slice(0, 5)}
													</span>

													<span>·</span>

													<span>
														{formatDuration(schedule)}
													</span>

													{#if schedule.component === 'light'}

														<span>·</span>

														<span>
															{schedule.power_pct} %
														</span>

													{/if}

													{#if Number(schedule.is_active) !== 1}

														<span>·</span>

														<span>
															{t('Inaktiv', 'Inactive', 'Joaktiv')}
														</span>

													{/if}

												</div>

											</div>

											<div class="flex items-center gap-2">

												{@render toggle(
													Number(schedule.is_active) === 1,
													!testMode || savingSchedule || showScheduleForm,
													() => toggleSchedule(schedule),
													`${componentName(schedule.component)}: ${t('Aktivieren oder deaktivieren', 'Enable or disable', 'Aktivizo ose çaktivizo')}`
												)}

												<button
													type="button"
													onclick={() => editSchedule(schedule)}
													disabled={!testMode || savingSchedule || showScheduleForm}
													aria-label={t('Zeitplan bearbeiten', 'Edit schedule', 'Ndrysho orarin')}
													title={t('Bearbeiten', 'Edit', 'Ndrysho')}
													class="flex h-8 w-8 items-center justify-center rounded-md border border-border text-secondary-text hover:bg-surface-muted hover:text-primary disabled:opacity-40"
												>
													{@render icon('edit', 'h-4 w-4')}
												</button>

												<button
													type="button"
													onclick={() => deleteSchedule(schedule)}
													disabled={!testMode || savingSchedule || showScheduleForm}
													aria-label={t('Zeitplan löschen', 'Delete schedule', 'Fshi orarin')}
													title={t('Löschen', 'Delete', 'Fshi')}
													class="flex h-8 w-8 items-center justify-center rounded-md border border-border text-secondary-text hover:border-danger/30 hover:bg-danger-light hover:text-danger disabled:opacity-40"
												>
													{@render icon('trash', 'h-4 w-4')}
												</button>

											</div>

										</div>

										{#if activationErrorId === Number(schedule.id) && scheduleFeedback}

											<div
												role="alert"
												class="mt-3 flex items-start gap-2 rounded-md border border-danger/30 bg-danger-light p-3 text-danger"
											>

												{@render icon('warning', 'h-4 w-4 shrink-0')}

												<div class="flex-1">

													<p class="text-[11px] font-semibold">
														{t(
															'Änderung nicht möglich',
															'Change not possible',
															'Ndryshimi nuk është i mundur'
														)}
													</p>

													<p class="mt-1 text-[11px] leading-4">
														{scheduleFeedback}
													</p>

												</div>

												<button
													type="button"
													onclick={clearScheduleFeedback}
													aria-label={t('Schließen', 'Close', 'Mbyll')}
												>
													{@render icon('close', 'h-4 w-4')}
												</button>

											</div>

										{/if}

									</div>

								{:else}

									<p class="py-4 text-center text-[12px] text-secondary-text">
										{t(
											'Noch keine Zeitpläne gespeichert.',
											'No saved schedules yet.',
											'Ende nuk ka orare të ruajtura.'
										)}
									</p>

								{/each}

							</div>

						{/if}

					</div>

				</div>

			</section>

		</div>

		<!-- STEUERUNGSPROTOKOLL -->

		<section class="mt-4 rounded-lg border border-border bg-surface p-5">

			<div class="mb-4 flex items-center justify-between gap-3">

				<div class="flex items-center gap-3">

					<span class="text-primary">
						{@render icon('list', 'h-7 w-7')}
					</span>

					<h2 class="text-lg font-semibold">
						{t(
							'Steuerungsprotokoll',
							'Control log',
							'Regjistri i kontrollit'
						)}
					</h2>

				</div>

				<span class="text-[11px] text-secondary-text">
					{t(
						`${commands.length} Einträge`,
						`${commands.length} entries`,
						`${commands.length} regjistrime`
					)}
				</span>

			</div>

			<div class="max-h-[280px] overflow-auto">

				<table class="w-full min-w-[650px] text-left text-[13px]">

					<thead class="sticky top-0 z-10 border-y border-border bg-surface">

						<tr>

							<th class="w-[24%] px-2 py-2.5 font-semibold">
								{t('Zeit', 'Time', 'Koha')}
							</th>

							<th class="w-[34%] px-2 py-2.5 font-semibold">
								{t('Aktion', 'Action', 'Veprimi')}
							</th>

							<th class="w-[27%] px-2 py-2.5 font-semibold">
								{t('Ausführung', 'Execution', 'Ekzekutimi')}
							</th>

							<th class="px-2 py-2.5 font-semibold">
								{t('Quelle', 'Source', 'Burimi')}
							</th>

						</tr>

					</thead>

					<tbody class="divide-y divide-border">

						{#each commands as command (command.id)}

							<tr>

								<td class="whitespace-nowrap px-2 py-3 tabular-nums">
									{formatDateTime(command.created_at)}
								</td>

								<td class="px-2 py-3">

									<span class={
										command.component === 'estop' &&
										command.action === 'activate'
											? 'font-medium text-danger'
											: ''
									}>
										{commandLabel(command)}
									</span>

								</td>

								<td class="px-2 py-3">

									<div
										class={`flex items-center gap-2 ${commandStatusColor(command)}`}
										title={command.error_message ?? ''}
									>

										{@render icon(
											commandStatusIcon(command),
											'h-4 w-4'
										)}

										{commandStatus(command)}

									</div>

								</td>

								<td class="px-2 py-3">
									{t('Manuell', 'Manual', 'Manual')}
								</td>

							</tr>

						{:else}

							<tr>

								<td colspan="4" class="py-8 text-center">

									<div class="flex flex-col items-center gap-2 text-secondary-text">

										{@render icon('clock', 'h-7 w-7')}

										<p class="text-[13px]">
											{t(
												'Keine Steuerungsbefehle verfügbar.',
												'No control commands available.',
												'Nuk ka komanda të disponueshme.'
											)}
										</p>

									</div>

								</td>

							</tr>

						{/each}

					</tbody>

				</table>

			</div>

		</section>

	</main>

</div>