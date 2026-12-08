import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { MAX_NAME_LENGTH, MAX_SAVED_FIGHTS } from "@/lib/saved-fights";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import type { db } from "@/server/db";
import { fights, users } from "@/server/db/schema";

/** Fights that players changed a lot are a few kilobytes. Anything much bigger isn't a fight. */
const MAX_FIGHT_LENGTH = 50_000;

const ids = z.array(z.string().max(100)).max(10).nullable();
const id = z.string().max(100).nullable();

/** A fight as SharedFight describes it, which the app checks again when it opens the fight. */
const sharedFight = z
	.object({
		v: z.literal(1),
		u: z.tuple([ids, ids]),
		g: z.tuple([id, id]),
		x: z.json().optional(),
	})
	.refine((fight) => JSON.stringify(fight).length <= MAX_FIGHT_LENGTH, {
		message: "The fight is too big to save.",
	});

const name = z.string().trim().min(1).max(MAX_NAME_LENGTH);

/** What the app gets back about each saved fight. */
const savedFight = {
	id: fights.id,
	name: fights.name,
	fight: fights.fight,
	createdAt: fights.createdAt,
};

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * How many more fights the player can save. Until the transaction ends, the player's other saves wait, so that two at
 * once can't go past the limit.
 */
async function getRoom(tx: Transaction, userId: string): Promise<number> {
	await tx
		.select({ id: users.id })
		.from(users)
		.where(eq(users.id, userId))
		.for("update");
	const [saved] = await tx
		.select({ count: count() })
		.from(fights)
		.where(eq(fights.userId, userId));
	return MAX_SAVED_FIGHTS - (saved?.count ?? 0);
}

/** The fights that each player saved in their account, newest first. */
export const fightRouter = createTRPCRouter({
	list: protectedProcedure.query(({ ctx }) =>
		ctx.db
			.select(savedFight)
			.from(fights)
			.where(eq(fights.userId, ctx.user.id))
			.orderBy(desc(fights.createdAt)),
	),

	save: protectedProcedure
		.input(z.object({ name, fight: sharedFight }))
		.mutation(({ ctx, input }) =>
			ctx.db.transaction(async (tx) => {
				if ((await getRoom(tx, ctx.user.id)) <= 0) {
					throw new TRPCError({
						code: "FORBIDDEN",
						message: `Players can save up to ${MAX_SAVED_FIGHTS} fights.`,
					});
				}
				const [created] = await tx
					.insert(fights)
					.values({ userId: ctx.user.id, ...input })
					.returning(savedFight);
				if (!created) throw new Error("The fight wasn't saved.");
				return created;
			}),
		),

	/**
	 * Takes over the fights that the player saved in their browser before they signed in, as many as there's room for,
	 * newest first. They keep the ids that the browser gave them, so that sending them again doesn't save them twice.
	 * Returns the ids of those that the account has now.
	 */
	saveMany: protectedProcedure
		.input(
			z.object({
				fights: z
					.array(
						z.object({
							id: z.uuid(),
							name,
							fight: sharedFight,
							createdAt: z.date(),
						}),
					)
					.max(MAX_SAVED_FIGHTS),
			}),
		)
		.mutation(({ ctx, input }) =>
			ctx.db.transaction(async (tx) => {
				const userId = ctx.user.id;
				const room = await getRoom(tx, userId);
				const sent = input.fights.map((fight) => fight.id);
				const kept =
					sent.length > 0
						? await tx
								.select({ id: fights.id })
								.from(fights)
								.where(and(eq(fights.userId, userId), inArray(fights.id, sent)))
						: [];
				const keptIds = new Set(kept.map((fight) => fight.id));

				const now = new Date();
				const added = input.fights
					.filter((fight) => !keptIds.has(fight.id))
					.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
					.slice(0, Math.max(room, 0))
					.map((fight) => ({
						...fight,
						userId,
						// A browser with its clock ahead mustn't put its fights above the newer ones.
						createdAt: fight.createdAt > now ? now : fight.createdAt,
					}));
				const created =
					added.length > 0
						? await tx
								.insert(fights)
								.values(added)
								// An id that another player's fight has already isn't taken over.
								.onConflictDoNothing()
								.returning({ id: fights.id })
						: [];
				return [...keptIds, ...created.map((fight) => fight.id)];
			}),
		),

	rename: protectedProcedure
		.input(z.object({ id: z.uuid(), name }))
		.mutation(async ({ ctx, input }) => {
			await ctx.db
				.update(fights)
				.set({ name: input.name })
				.where(and(eq(fights.id, input.id), eq(fights.userId, ctx.user.id)));
		}),

	remove: protectedProcedure
		.input(z.object({ id: z.uuid() }))
		.mutation(async ({ ctx, input }) => {
			await ctx.db
				.delete(fights)
				.where(and(eq(fights.id, input.id), eq(fights.userId, ctx.user.id)));
		}),
});
