import { expect, test } from "@jest/globals";
import { simulate } from "@/simulation/simulate";
import {
	createTarget,
	createWeapon,
	SITUATION,
} from "@/simulation/tests/fixtures";
import type { TargetGroup } from "@/simulation/types";
import {
	formatChance,
	getChanceOfAtLeast,
	getMostLikely,
	getOutcomes,
	getPercentile,
	getQuartiles,
	getRemains,
} from "../outcome";

const CHANCES = [0.1, 0.2, 0.4, 0.2, 0.1];

test("quartiles split the results into four equal parts", () => {
	expect(getQuartiles(CHANCES)).toEqual([1, 2, 3]);
	expect(getQuartiles([1])).toEqual([0, 0, 0]);
	expect(getQuartiles([0.25, 0.25, 0.25, 0.25])).toEqual([0, 1, 2]);
});

test("percentiles and the most likely result are exact results", () => {
	expect(getPercentile(CHANCES, 0.5)).toBe(2);
	expect(getMostLikely(CHANCES)).toBe(2);
});

test("chances of at least one result include the better ones", () => {
	expect(getChanceOfAtLeast(CHANCES, 3)).toBeCloseTo(0.3);
});

test("what's left of a unit is the other side of its losses", () => {
	const none = { mean: 0, deviation: 0, chances: [1] };
	const losses = { mean: 2, deviation: 1, chances: CHANCES };
	const after = { destroyed: [0, 0.1], slain: [none, losses], damage: [] };

	expect(getRemains(after, { noun: "model", total: 4 })).toEqual([
		{ mean: 4, low: 4, high: 4 },
		{ mean: 2, low: 1, high: 3 },
	]);
	expect(getRemains(after, { noun: "wound", total: 4 })).toEqual([]);
});

test("rare results aren't shown as impossible or certain", () => {
	expect([0, 0.001, 0.5, 0.999, 1].map(formatChance)).toEqual([
		"0%",
		"<1%",
		"50%",
		">99%",
		"100%",
	]);
});

test("slain models matter most, unless there usually aren't any", () => {
	function getNouns(...groups: Partial<TargetGroup>[]) {
		const attack = { weapons: [createWeapon()], situation: SITUATION };
		const result = simulate({ attack, target: createTarget(groups) });
		return getOutcomes(result).map(({ noun }) => noun);
	}

	expect(getNouns({ models: 10 })).toEqual(["model"]);
	expect(getNouns({ models: 1, wounds: 10 })).toEqual(["wound"]);
	expect(getNouns({ models: 10, wounds: 2 })).toEqual(["model", "wound"]);
	expect(getNouns({ models: 10, wounds: 5 })).toEqual(["wound", "model"]);
});
