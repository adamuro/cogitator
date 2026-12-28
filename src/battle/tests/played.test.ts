import { describe, expect, it } from "@jest/globals";
import { simulateRepeats } from "@/simulation/repeats";
import { simulate } from "@/simulation/simulate";
import { getAttacks } from "../attackers";
import { NO_DETACHMENTS } from "../detachments";
import { getTotal, playOut } from "../played";
import { getFight, NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { Battle } from "../types";
import { createUnit } from "../unit";
import { createSquad } from "./fixtures";

function createBattle(battle: Partial<Battle> = {}): Battle {
	return {
		attacker: createUnit(createSquad()),
		defender: createUnit(createSquad({ id: "enemy", name: "Enemy" })),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
		...battle,
	};
}

/** What a unit does on its own, as the worker of the browser plays it out. */
function simulateAlone(battle: Battle | undefined) {
	const fight = battle && getFight(battle);
	if (!fight) throw new Error("Nothing can happen.");
	return { fight, result: simulate(fight) };
}

describe("Playing out a fight on the server", () => {
	it("gives the numbers that the browser comes to", () => {
		const battle = createBattle();
		const { fight, result } = simulateAlone(battle);
		const played = playOut(battle);

		expect(played).toEqual({ result, repeats: simulateRepeats(fight, result) });
		expect(played && getTotal(played)).toEqual(result);
	});

	it("knows what several attackers do together, and what each does on its own", () => {
		const others = [
			createBattle({
				attacker: createUnit(createSquad({ id: "raiders", name: "Raiders" })),
				defender: null,
				attackType: "melee",
			}),
			createBattle({
				attacker: createUnit(createSquad({ id: "drones", weapons: [] })),
				defender: null,
			}),
		];
		const battle = createBattle({ others });
		const played = playOut(battle);
		if (!played || !("sequence" in played)) throw new Error("It's missing.");

		const [first, second] = getAttacks(battle);
		// The last one has nothing to attack with.
		expect(played.alone).toEqual([
			simulateAlone(first).result,
			simulateAlone(second).result,
			null,
		]);
		const total = getTotal(played);
		expect(total).toBe(played.sequence.total);
		expect(total.damage.mean).toBeGreaterThan(
			played.alone[0]?.damage.mean ?? Number.POSITIVE_INFINITY,
		);
	});

	it("has nothing to say about a fight in which nothing happens", () => {
		const unarmed = createUnit(createSquad({ weapons: [] }));
		expect(playOut(createBattle({ defender: null }))).toBeNull();
		expect(playOut(createBattle({ attacker: unarmed }))).toBeNull();
	});

	it("leaves a fight that takes too long to the browser", () => {
		const horde = createSquad({
			models: [
				{
					name: "Trooper",
					count: 5000,
					maxCount: 5000,
					toughness: 3,
					wounds: 1,
					save: 5,
				},
			],
		});
		expect(playOut(createBattle({ attacker: createUnit(horde) }))).toBeNull();
	});
});
