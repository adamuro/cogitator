import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { lt, sql } from "drizzle-orm";
import { after } from "next/server";

import { env } from "@/env";
import { SIGNED_IN_DAYS } from "@/lib/sign-in";
import { SITE_URL } from "@/lib/site";
import { db } from "@/server/db";
import { accounts, sessions, users, verifications } from "@/server/db/schema";
import { getCredentials, getProviders } from "@/server/sign-in";

const DAY = 24 * 60 * 60;

/**
 * Signs players in with the services that the app has the credentials of. Without one, signing in is off: in
 * production Better Auth refuses to start without its secret, as soon as it's created.
 */
export const auth = getProviders().length > 0 ? createAuth() : null;

/**
 * A player who signs in with another service keeps their account, if both services say that the player owns its email
 * address.
 */
function createAuth() {
	const google = getCredentials("google");
	const discord = getCredentials("discord");

	return betterAuth({
		appName: "Cogitator",
		baseURL:
			env.BETTER_AUTH_URL ??
			(env.NODE_ENV === "production" ? SITE_URL : "http://localhost:3000"),
		secret: env.BETTER_AUTH_SECRET,
		database: drizzleAdapter(db, {
			provider: "pg",
			schema: {
				user: users,
				session: sessions,
				account: accounts,
				verification: verifications,
			},
		}),
		socialProviders: {
			// Players with more than one Google account choose which one to sign in with.
			...(google && {
				google: { ...google, prompt: "select_account" as const },
			}),
			...(discord && { discord }),
		},
		session: {
			// Players come back now and then, so they stay signed in for a month after their last visit.
			expiresIn: SIGNED_IN_DAYS * DAY,
			updateAge: DAY,
			// Deleting the account takes a sign-in from the last day, so that whoever finds a browser left signed in can't.
			freshAge: DAY,
			// Most visits then only read the signed cookie, without asking the database.
			cookieCache: { enabled: true, maxAge: 5 * 60 },
		},
		databaseHooks: {
			session: {
				create: {
					// The player doesn't wait for it, and is signed in even if it fails.
					after: async () => after(deleteExpiredSessions),
				},
			},
		},
		// The fights that the account saved go with it.
		user: { deleteUser: { enabled: true } },
		account: {
			// The app only needs to know who signed in, but the tokens of the service are kept, so they're encrypted.
			encryptOAuthTokens: true,
		},
		// A player who couldn't sign in goes back to the app, which tells them why, instead of to a page of Better Auth.
		onAPIError: { errorURL: "/" },
	});
}

/**
 * Deletes the sign-ins of all players that have run out, each time that one of them signs in. Better Auth only does so
 * when a browser comes back with one, but browsers forget them by then, so their IP addresses would stay for good. The
 * time is the database's, so that a computer with a wrong clock doesn't delete those that are still valid.
 */
async function deleteExpiredSessions() {
	await db.delete(sessions).where(lt(sessions.expiresAt, sql`now()`));
}
