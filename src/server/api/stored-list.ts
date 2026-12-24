import { z } from "zod";

import { MAX_LIST_NAME_LENGTH, type StoredList } from "@/lists/stored";
import type { ReadItem, ReadList, ReadUnit } from "@/lists/types";

/** The biggest lists are tens of kilobytes. Anything much bigger isn't a list. */
const MAX_LIST_LENGTH = 200_000;

const text = z.string().max(1000);
const many = <T extends z.ZodType>(item: T) => z.array(item).max(1000);

/** The ids that the browser gives lists, and those that it could give them later. */
export const listId = z.string().regex(/^[\w-]{1,64}$/);

/** A name that the player gives a list. */
export const listName = z.string().trim().min(1).max(MAX_LIST_NAME_LENGTH);

// Every key of each part, so that none of them can be forgotten here, which would leave it out of the account.

const readItem: z.ZodType<ReadItem> = z.lazy(() =>
	z.object({
		name: text,
		count: z.number(),
		items: many(readItem).optional(),
		alias: text.optional(),
	} satisfies Record<keyof ReadItem, z.ZodType>),
);

const unitKeys = {
	name: text,
	points: z.number().optional(),
	size: z.number().optional(),
	items: many(readItem),
	enhancement: text.optional(),
	abilities: many(text).optional(),
	group: z.number().optional(),
} satisfies Record<keyof ReadUnit, z.ZodType>;

const listKeys = {
	name: text.optional(),
	about: many(text),
	units: many(z.object(unitKeys)),
} satisfies Record<keyof ReadList, z.ZodType>;

const storedKeys = {
	id: listId,
	importedAt: z.iso.datetime(),
	name: text,
	army: text.optional(),
	size: z.number().int().min(0),
	list: z.object(listKeys),
} satisfies Record<keyof StoredList, z.ZodType>;

/**
 * An army list as the browser keeps it, which the app checks again when it opens the list. Keys that it doesn't have,
 * which no version of the app gave lists, are left out, so that the list still gets to the account.
 */
export const storedList = z
	.object(storedKeys)
	.refine((list) => JSON.stringify(list).length <= MAX_LIST_LENGTH, {
		message: "The list is too big to keep.",
	});
