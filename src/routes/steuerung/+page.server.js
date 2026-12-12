export async function load({ fetch }) {
	let status = null;
	let latest = null;
	let targets = null;
	let schedules = [];
	let commands = [];
	let connectionError = false;

	// Systemstatus des Testgeräts laden
	try {
		const response = await fetch(
			'/api/v1/status?device_id=biobox-sim-01'
		);

		if (response.ok) {
			status = await response.json();
		} else {
			connectionError = true;
		}
	} catch (error) {
		connectionError = true;
		console.error('Systemstatus konnte nicht geladen werden:', error);
	}

	// Sensordaten laden
	try {
		const response = await fetch('/api/v1/telemetry');

		if (response.ok) {
			const result = await response.json();

			if (result.device_id === 'biobox-sim-01') {
				latest = result;
			}
		}
	} catch (error) {
		console.error('Sensordaten konnten nicht geladen werden:', error);
	}

	// Zielwerte laden
	try {
		const response = await fetch('/api/v1/control-targets');

		if (response.ok) {
			targets = await response.json();
		}
	} catch (error) {
		console.error('Zielwerte konnten nicht geladen werden:', error);
	}

	// Zeitpläne laden
	try {
		const response = await fetch('/api/v1/control-schedules');

		if (response.ok) {
			const result = await response.json();

			if (Array.isArray(result)) {
				schedules = result;
			}
		}
	} catch (error) {
		console.error('Zeitpläne konnten nicht geladen werden:', error);
	}

	// Steuerungsprotokoll laden
	try {
		const response = await fetch('/api/v1/actuators/history');

		if (response.ok) {
			const result = await response.json();

			if (Array.isArray(result)) {
				commands = result;
			}
		}
	} catch (error) {
		console.error('Steuerungsprotokoll konnte nicht geladen werden:', error);
	}

	return {
		status,
		latest,
		targets,
		schedules,
		commands,
		connectionError
	};
}