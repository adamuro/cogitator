import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { MAX_LISTS, mergeLists, type StoredList } from "@/lists/stored";
import { listId, listName, storedList } from "@/server/api/stored-list";
import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import { armyLists, users } from "@/server/db/schema";

type Row = typeof armyLists.$inferSelect;

function toStored({ id, importedAt, name, army, size, list }: Row): StoredList {
	return {
		id,
		importedAt: importedAt.toISOString(),
		name,
		...(army !== null && { army }),
		size,
		list,
	};
}

/** The army lists that each player imported, kept in their account, newest first. */
export const listRouter = createTRPCRouter({
	list: protectedProcedure.query(async ({ ctx }) => {
		const rows = await ctx.db
			.select()
			.from(armyLists)
			.where(eq(armyLists.userId, ctx.user.id))
			.orderBy(desc(armyLists.importedAt));
		return rows.map(toStored);
	}),

	/**
	 * Puts lists among those in the account, as mergeLists() does, such as one that the player imported or took back
	 * deleting, or those that their browser kept before they signed in. Returns the lists that the account has then.
	 */
	save: protectedProcedure
		.input(z.object({ lists: z.array(storedList).min(1).max(MAX_LISTS) }))
		.mutation(({ ctx, input }) =>
			ctx.db.transaction(async (tx) => {
				const userId = ctx.user.id;
				// The player's other changes wait until this one ends, so that two at once can't keep too many lists.
				await tx
					.select({ id: users.id })
					.from(users)
					.where(eq(users.id, userId))
					.for("update");
				const had = (
					await tx.select().from(armyLists).where(eq(armyLists.userId, userId))
				).map(toStored);

				const now = Date.now();
				const sent = input.lists.map((list) => ({
					...list,
					// A browser with its clock ahead mustn't put its lists above the newer ones.
					importedAt: new Date(
						Math.min(Date.parse(list.importedAt), now),
					).toISOString(),
				}));
				const kept = mergeLists(had, sent);
				const keptIds = new Set(kept.map((list) => list.id));
				const hadIds = new Set(had.map((list) => list.id));

				const gone = had.filter((list) => !keptIds.has(list.id));
				if (gone.length > 0) {
					await tx.delete(armyLists).where(
						and(
							eq(armyLists.userId, userId),
							inArray(
								armyLists.id,
								gone.map((list) => list.id),
							),
						),
					);
				}
				const added = kept.filter((list) => !hadIds.has(list.id));
				if (added.length > 0) {
					await tx.insert(armyLists).values(
						added.map(({ army, importedAt, ...list }) => ({
							...list,
							userId,
							army: army ?? null,
							importedAt: new Date(importedAt),
						})),
					);
				}
				return kept;
			}),
		),

	rename: protectedProcedure
		.input(z.object({ id: listId, name: listName }))
		.mutation(async ({ ctx, input }) => {
			await ctx.db
				.update(armyLists)
				.set({ name: input.name })
				.where(
					and(eq(armyLists.userId, ctx.user.id), eq(armyLists.id, input.id)),
				);
		}),

	remove: protectedProcedure
		.input(z.object({ id: listId }))
		.mutation(async ({ ctx, input }) => {
			await ctx.db
				.delete(armyLists)
				.where(
					and(eq(armyLists.userId, ctx.user.id), eq(armyLists.id, input.id)),
				);
		}),
});
