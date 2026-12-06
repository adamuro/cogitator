import { expect, test } from "@jest/globals";
import { getActivationsNeeded, simulateRepeats } from "../repeats";
import { simulate } from "../simulate";
import type { TargetGroup } from "../types";
import { SITUATION, createTarget, createWeapon } from "./fixtures";

function repeat(attacks: string, group: Partial<TargetGroup>, keywords = [""]) {
	const fight = {
		attack: {
			weapons: [createWeapon({ attacks, keywords })],
			situation: SITUATION,
		},
		target: createTarget([group]),
	};
	const result = simulate(fight);
	return {
		result,
		needed: getActivationsNeeded(fight, result),
		repeats: simulateRepeats(fight, result),
	};
}

test("damage adds up over several activations", () => {
	const { needed, repeats } = repeat("3", { models: 1, wounds: 3 });
	const destroyed = repeats?.destroyed ?? [];

	// Every attack hits on a 3+ and wounds on a 4+.
	expect(needed).toBeCloseTo(3, 1);
	expect(destroyed[0]).toBeCloseTo((1 / 3) ** 3, 1);
	expect(destroyed[1]).toBeCloseTo(0.32, 1);
	expect(destroyed).toHaveLength(5);
	// Six attacks in two activations, but the target only has three wounds to lose.
	expect(repeats?.damage[1]?.mean).toBeCloseTo(1.88, 1);
	expect(repeats?.slain[4]?.mean).toBeCloseTo(destroyed[4] ?? 0, 2);
});

test("the losses never go down", () => {
	const { repeats } = repeat("6", { models: 5, wounds: 2 });
	const means = repeats?.damage.map(({ mean }) => mean) ?? [];

	expect(means.length).toBeGreaterThan(2);
	for (const [index, mean] of means.slice(1).entries()) {
		expect(mean).toBeGreaterThan(means[index] ?? 0);
	}
});

test("the first activation is the one that was simulated", () => {
	const { result, repeats } = repeat("3", { models: 1, wounds: 3 });

	expect(repeats?.destroyed[0]).toBe(result.destroyed);
	expect(repeats?.slain[0]).toBe(result.slain);
	expect(repeats?.damage[0]).toBe(result.damage);
});

test("Blast weapons get worse when there are fewer models left", () => {
	const keywords = ["TORRENT", "BLAST 5"];
	const blast = repeat("1", { models: 5, toughness: 1 }, keywords).repeats;
	const chances = blast?.destroyed ?? [];

	// The first activation has six attacks, the following ones have one.
	const six = repeat("6", { models: 5, toughness: 1 }, ["TORRENT"]).repeats;
	const three = six?.destroyed ?? [];
	expect(chances[0]).toBeCloseTo(three[0] ?? 0, 1);
	expect(chances[1]).toBeLessThan(three[1] ?? 0);
});

test("hopeless attacks aren't repeated", () => {
	const { needed, repeats } = repeat("1", { models: 20 });

	expect(needed).toBeGreaterThan(10);
	expect(repeats).toBeNull();
});
