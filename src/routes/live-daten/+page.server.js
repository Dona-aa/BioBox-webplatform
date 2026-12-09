export async function load({ fetch }) {
	const response = await fetch('/api/v1/telemetry');

	if (!response.ok) {
		return {
			latest: null,
			history: [],
			connectionError: response.status !== 404
		};
	}

	const latest = await response.json();

	const now = Date.now();
	const measuredAt = new Date(latest.measured_at).getTime();

	const end = now - measuredAt > 120000 ? measuredAt : now;

	const from = new Date(end - 60 * 60 * 1000).toISOString();
	const to = new Date(end).toISOString();

	const historyResponse = await fetch(
		`/api/v1/telemetry?from=${from}&to=${to}`
	);

	const history = historyResponse.ok
		? await historyResponse.json()
		: [];

	return {
		latest,
		history: history.filter(
			(row) => row.device_id === latest.device_id
		),
		connectionError: !historyResponse.ok
	};
}