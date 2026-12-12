import { randomBytes, createHash } from 'node:crypto';
import { dev } from '$app/environment';
import { db } from '$lib/server/db.js';

const sessionDuration = 60 * 60 * 24 * 7;

// Session-Token hashen
function hashToken(token) {
	return createHash('sha256').update(token).digest('hex');
}

// Session-Cookie speichern
function setSessionCookie(cookies, name, token, maxAge = sessionDuration) {
	cookies.set(name, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		maxAge
	});
}

// Neue Session erstellen
export async function createSession(userId, cookies) {
	const token = randomBytes(32).toString('hex');
	const tokenHash = hashToken(token);

	const expiresAt = new Date(Date.now() + sessionDuration * 1000);

	const previousToken = cookies.get(`account_${userId}`);

	await db.execute(
		`INSERT INTO sessions (token_hash, user_id, expires_at)
		 VALUES (?, ?, ?)`,
		[tokenHash, userId, expiresAt]
	);

	// Alte Session desselben Kontos entfernen
	if (previousToken) {
		await db.execute(
			`DELETE FROM sessions
			 WHERE token_hash = ? AND user_id = ?`,
			[hashToken(previousToken), userId]
		);
	}

	// Aktives Konto
	setSessionCookie(cookies, 'session', token);

	// Angemeldetes Konto merken
	setSessionCookie(cookies, `account_${userId}`, token);
}

// Session überprüfen
export async function validateSession(token) {
	if (!token) return null;

	const tokenHash = hashToken(token);

	const [sessions] = await db.execute(
		`SELECT
			users.id,
			users.username,
			users.email,
			users.role
		FROM sessions
		JOIN users ON users.id = sessions.user_id
		WHERE sessions.token_hash = ?
		AND sessions.expires_at > NOW()
		LIMIT 1`,
		[tokenHash]
	);

	if (sessions.length === 0) {
		return null;
	}

	return sessions[0];
}

// Angemeldete Konten des Browsers abrufen
export async function getSavedAccounts(cookies) {
	const accounts = [];

	for (const cookie of cookies.getAll()) {
		if (!/^account_\d+$/.test(cookie.name)) continue;

		const user = await validateSession(cookie.value);

		if (
			user &&
			cookie.name === `account_${user.id}`
		) {
			accounts.push(user);
		} else {
			cookies.delete(cookie.name, {
				path: '/'
			});
		}
	}

	return accounts;
}

// Zwischen angemeldeten Konten wechseln
export async function switchAccount(userId, cookies) {
	const token = cookies.get(`account_${userId}`);

	if (!token) return false;

	const user = await validateSession(token);

	if (!user || String(user.id) !== String(userId)) {
		cookies.delete(`account_${userId}`, {
			path: '/'
		});

		return false;
	}

	setSessionCookie(cookies, 'session', token);

	return true;
}

// Aktuelle Session löschen
export async function deleteSession(cookies) {
	const token = cookies.get('session');

	if (token) {
		await db.execute(
			'DELETE FROM sessions WHERE token_hash = ?',
			[hashToken(token)]
		);

		// Zugehöriges gespeichertes Konto entfernen
		for (const cookie of cookies.getAll()) {
			if (
				/^account_\d+$/.test(cookie.name) &&
				cookie.value === token
			) {
				cookies.delete(cookie.name, {
					path: '/'
				});
			}
		}
	}

	cookies.delete('session', {
		path: '/'
	});
}