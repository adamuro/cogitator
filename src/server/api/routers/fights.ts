import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { getKind, SAVED_KINDS, type SavedKind } from "@/battle/saved";
import { MAX_NAME_LENGTH, MAX_SAVED_FIGHTS } from "@/lib/saved-fights";
import { sharedFight } from "@/server/api/shared-fight";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import type { db } from "@/server/db";
import { fights, users } from "@/server/db/schema";

const name = z.string().trim().min(1).max(MAX_NAME_LENGTH);

/** What the app gets back about each saved fight. */
const savedFight = {
	id: fights.id,
	name: fights.name,
	fight: fights.fight,
	createdAt: fights.createdAt,
};

/** What getKind() says about a fight: one with a single unit is just that side. */
const kind = sql<SavedKind>`case
	when jsonb_typeof(${fights.fight}->'u'->1) = 'null' then 'attacker'
	when jsonb_typeof(${fights.fight}->'u'->0) = 'null' then 'defender'
	else 'fight'
end`;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Tells how many more fights of a kind the player can save. Until the transaction ends, the player's other saves wait,
 * so that two at once can't go past the limit.
 */
async function getRoom(
	tx: Transaction,
	userId: string,
): Promise<(kind: SavedKind) => number> {
	await tx
		.select({ id: users.id })
		.from(users)
		.where(eq(users.id, userId))
		.for("update");
	const saved = await tx
		.select({ kind, count: count() })
		.from(fights)
		.where(eq(fights.userId, userId))
		.groupBy(kind);
	const counts = new Map(saved.map(({ kind, count }) => [kind, count]));
	return (kind) => Math.max(MAX_SAVED_FIGHTS - (counts.get(kind) ?? 0), 0);
}

/** The fights that each player saved in their account, and the attackers and defenders, newest first. */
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
				const getRoomFor = await getRoom(tx, ctx.user.id);
				const kind = getKind(input.fight);
				if (getRoomFor(kind) === 0) {
					throw new TRPCError({
						code: "FORBIDDEN",
						message: `Players can save up to ${MAX_SAVED_FIGHTS} ${kind}s.`,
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
	 * Takes over the fights that the player saved in their browser before they signed in, as many of each kind as there's
	 * room for, newest first. They keep the ids that the browser gave them, so that sending them again doesn't save them
	 * twice. Returns the ids of those that the account has now.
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
				const getRoomFor = await getRoom(tx, userId);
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
				const newest = input.fights
					.filter((fight) => !keptIds.has(fight.id))
					.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
				const added = SAVED_KINDS.flatMap((kind) =>
					newest
						.filter(({ fight }) => getKind(fight) === kind)
						.slice(0, getRoomFor(kind)),
				).map((fight) => ({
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

	/**
	 * Saves a fight in the place of another one of the same kind, which is then the newest. With one of another kind,
	 * players could go past the limit of each. When an overwrite is undone, the old fight gets back the time that it was
	 * saved at.
	 */
	replace: protectedProcedure
		.input(
			z.object({
				id: z.uuid(),
				name,
				fight: sharedFight,
				createdAt: z.date().optional(),
			}),
		)
		.mutation(async ({ ctx, input: { id, createdAt, ...changes } }) => {
			const now = new Date();
			const [replaced] = await ctx.db
				.update(fights)
				.set({
					...changes,
					// A browser with its clock ahead mustn't put the fight above the newer ones.
					createdAt: createdAt && createdAt < now ? createdAt : now,
				})
				.where(
					and(
						eq(fights.id, id),
						eq(fights.userId, ctx.user.id),
						eq(kind, getKind(changes.fight)),
					),
				)
				.returning(savedFight);
			// The player may have deleted it on another device.
			if (!replaced) throw new TRPCError({ code: "NOT_FOUND" });
			return replaced;
		}),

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
