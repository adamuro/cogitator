import { describe, expect, it } from "@jest/globals";
import { simulate } from "@/simulation/simulate";
import { NO_DETACHMENTS } from "../detachments";
import { getOutcomes, type Outcome } from "../outcome";
import { getPointsLost } from "../points";
import {
	describeResult,
	type FightPreview,
	getMatchup,
	previewFight,
} from "../preview";
import { getFight, NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { Battle } from "../types";
import { attachUnit, createCustomUnit, createUnit } from "../unit";
import { createLeader, createSquad } from "./fixtures";

const squad = createSquad();
const enemy = createSquad({ id: "enemy", name: "Enemy" });

function createBattle(battle: Partial<Battle> = {}): Battle {
	return {
		attacker: createUnit(squad),
		defender: createUnit(enemy),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
		...battle,
	};
}

describe("The preview of a fight", () => {
	it("shows the result that the app shows first", () => {
		const battle = createBattle();
		const fight = getFight(battle);
		if (!fight || !battle.defender) throw new Error("Nothing can happen.");
		const result = simulate(fight);

		expect(previewFight(battle)).toEqual({
			attacker: "Squad",
			defender: "Enemy",
			type: "Shooting",
			outcome: getOutcomes(result)[0],
			destroyed: result.destroyed,
			points: { total: 80, lost: getPointsLost(battle.defender, result) },
		});
	});

	it("names every datasheet of a unit", () => {
		const attacker = attachUnit(createUnit(squad), createLeader());
		expect(previewFight(createBattle({ attacker }))?.attacker).toBe(
			"Squad + Leader",
		);
	});

	it("leaves out the points of a unit that has none", () => {
		const defender = createCustomUnit("Gun line");
		expect(previewFight(createBattle({ defender }))?.points).toBeNull();
	});

	it("shows what several attackers do together", () => {
		const other = createBattle({
			attacker: createUnit(createSquad({ id: "raiders", name: "Raiders" })),
			defender: null,
			attackType: "melee",
		});
		const unarmed = {
			...other,
			attacker: createUnit(
				createSquad({ id: "drones", name: "Drones", weapons: [] }),
			),
		};
		const alone = previewFight(createBattle());
		const together = previewFight(createBattle({ others: [other, unarmed] }));

		expect(together).toMatchObject({
			attacker: "Squad, Raiders, Drones",
			defender: "Enemy",
			type: "Shooting and fighting",
		});
		expect(together?.outcome.mean).toBeGreaterThan(alone?.outcome.mean ?? 0);
		expect(together?.points?.lost).toBeGreaterThan(alone?.points?.lost ?? 0);
	});

	it("can't show a fight in which nothing happens", () => {
		const unarmed = createUnit(createSquad({ weapons: [] }));
		expect(previewFight(createBattle({ defender: null }))).toBeNull();
		expect(previewFight(createBattle({ attacker: unarmed }))).toBeNull();
	});

	it("leaves out a fight that takes too long to play out", () => {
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
		const attacker = createUnit(horde);
		expect(previewFight(createBattle({ attacker }))).toBeNull();
	});
});

describe("The text of a preview", () => {
	const outcome: Outcome = {
		noun: "model",
		verb: "slain",
		total: 10,
		mean: 1.94,
		deviation: 1.1,
		chances: [0.1, 0.3, 0.3, 0.2, 0.1],
	};
	const preview: FightPreview = {
		attacker: "Intercessor Squad",
		defender: "Boyz",
		type: "Shooting",
		outcome,
		destroyed: 0.02,
		points: { total: 85, lost: 13.4 },
	};

	it("names who fights whom", () => {
		expect(getMatchup(preview)).toBe("Intercessor Squad vs Boyz");
	});

	it("sums up the result", () => {
		expect(describeResult(preview)).toBe(
			"Shooting: 1.9 of 10 models slain on average. The defender loses 13 of its 85 points, and is destroyed 2% of the time.",
		);
	});

	it("leaves out the points if they aren't known", () => {
		const wounds: Outcome = {
			...outcome,
			noun: "wound",
			verb: "lost",
			total: 1,
			mean: 0.82,
		};
		expect(
			describeResult({
				...preview,
				type: "Fighting",
				outcome: wounds,
				destroyed: 0.002,
				points: null,
			}),
		).toBe(
			"Fighting: 0.8 of 1 wound lost on average. The defender is destroyed <1% of the time.",
		);
	});
});
