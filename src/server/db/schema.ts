import { index, pgTableCreator, primaryKey } from "drizzle-orm/pg-core";
import type { SharedFight } from "@/battle/share";
import type { ReadList } from "@/lists/types";

/**
 * Every table starts with "cogitator_", so that the database can be shared with other projects.
 *
 * @see https://orm.drizzle.team/docs/goodies#multi-project-schema
 */
export const createTable = pgTableCreator((name) => `cogitator_${name}`);

/*
 * The tables of players who signed in, with the fields that Better Auth expects.
 * @see https://www.better-auth.com/docs/concepts/database#core-schema
 */

export const users = createTable("user", (d) => ({
	id: d.text().primaryKey(),
	name: d.text().notNull(),
	email: d.text().notNull().unique(),
	emailVerified: d.boolean().notNull().default(false),
	image: d.text(),
	createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
	updatedAt: d
		.timestamp({ withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date()),
}));

export const sessions = createTable(
	"session",
	(d) => ({
		id: d.text().primaryKey(),
		expiresAt: d.timestamp({ withTimezone: true }).notNull(),
		token: d.text().notNull().unique(),
		createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
		updatedAt: d
			.timestamp({ withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
		ipAddress: d.text(),
		userAgent: d.text(),
		userId: d
			.text()
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
	}),
	(t) => [index("cogitator_session_user_idx").on(t.userId)],
);

/** How a player signs in: one row for each service, which links them to the same player. */
export const accounts = createTable(
	"account",
	(d) => ({
		id: d.text().primaryKey(),
		accountId: d.text().notNull(),
		providerId: d.text().notNull(),
		userId: d
			.text()
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		accessToken: d.text(),
		refreshToken: d.text(),
		idToken: d.text(),
		accessTokenExpiresAt: d.timestamp({ withTimezone: true }),
		refreshTokenExpiresAt: d.timestamp({ withTimezone: true }),
		scope: d.text(),
		password: d.text(),
		createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
		updatedAt: d
			.timestamp({ withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	}),
	(t) => [index("cogitator_account_user_idx").on(t.userId)],
);

/** Short-lived values, such as the state of a sign-in that's on its way back from a service. */
export const verifications = createTable(
	"verification",
	(d) => ({
		id: d.text().primaryKey(),
		identifier: d.text().notNull(),
		value: d.text().notNull(),
		expiresAt: d.timestamp({ withTimezone: true }).notNull(),
		createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
		updatedAt: d
			.timestamp({ withTimezone: true })
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date()),
	}),
	(t) => [index("cogitator_verification_identifier_idx").on(t.identifier)],
);

/**
 * The fights that players saved, described the way that links describe them, so that they get the latest rules when
 * they're opened. Saved attackers and defenders are fights without the other side.
 */
export const fights = createTable(
	"fight",
	(d) => ({
		id: d.uuid().primaryKey().defaultRandom(),
		userId: d
			.text()
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** Who fights whom, such as "Intercessor Squad vs Boyz", or the unit of a single side. */
		name: d.text().notNull(),
		fight: d.jsonb().$type<SharedFight>().notNull(),
		/** When it was saved, or when another fight took its place. */
		createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
	}),
	(t) => [index("cogitator_fight_user_idx").on(t.userId, t.createdAt)],
);

/**
 * The army lists that players imported, as they were read, so that their names are looked up in the catalogue again
 * each time that they're opened. The browser gives each one its id, which only has to differ from the player's other
 * lists.
 */
export const armyLists = createTable(
	"army_list",
	(d) => ({
		userId: d
			.text()
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		id: d.text().notNull(),
		/** What the app calls it, as matching it named it when it was imported. */
		name: d.text().notNull(),
		/** The army that it's for, if that's known. */
		army: d.text(),
		/** How many units it has, attached characters counted with their units. */
		size: d.integer().notNull(),
		list: d.jsonb().$type<ReadList>().notNull(),
		importedAt: d.timestamp({ withTimezone: true }).notNull(),
	}),
	(t) => [primaryKey({ columns: [t.userId, t.id] })],
);
