import { db } from '$lib/server/db.js';

export async function load({ locals }) {
	const user = locals.user ?? null;

	let notificationCount = 0;

	if (user) {
		const [rows] = await db.execute(`
			SELECT COUNT(*) AS count
			FROM alerts
			WHERE is_resolved = FALSE
			AND acknowledged_at IS NULL
		`);

		notificationCount = Number(rows[0].count);
	}

	return {
		user,
		notificationCount
	};
}