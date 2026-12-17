import { z } from "zod";

import { MAX_ATTACKERS } from "@/battle/attackers";
import type { SharedFight } from "@/battle/share";

/** Fights that players changed a lot are a few kilobytes. Anything much bigger isn't a fight. */
const MAX_FIGHT_LENGTH = 50_000;

const id = z.string().max(100);
const ids = z.array(id).max(100);

/** What every attacker of a fight has, so that each of them can be described on its own. */
const attack = {
	v: z.literal(1),
	u: z.tuple([ids.nullable(), ids.nullable()]),
	g: z.tuple([id.nullable(), id.nullable()]),
	d: z.tuple([ids, ids]).optional(),
	e: z.tuple([id.nullable(), id.nullable()]).optional(),
	x: z.json().optional(),
};

/** Every key of a fight, so that none of them can be forgotten here. */
const keys = {
	...attack,
	a: z
		.array(
			z.strictObject(attack).refine(({ u: [attacker] }) => attacker !== null),
		)
		.max(MAX_ATTACKERS - 1)
		.optional(),
} satisfies Record<keyof SharedFight, z.ZodType>;

/**
 * A fight as SharedFight describes it, which the app checks again when it opens the fight. Keys that it doesn't have
 * are refused, rather than left out without the player knowing.
 */
export const sharedFight = z
	.strictObject(keys)
	.refine((fight) => JSON.stringify(fight).length <= MAX_FIGHT_LENGTH, {
		message: "The fight is too big to save.",
	});
