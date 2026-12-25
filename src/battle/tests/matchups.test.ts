import { describe, expect, test } from "@jest/globals";
import type { Unit } from "@/catalogue/types";
import { simulate } from "@/simulation/simulate";
import { getAttacks, MAX_ATTACKERS, nameAttackers } from "../attackers";
import {
	countPicked,
	formatDestroyed,
	getBestMatchups,
	getMatchedAttacker,
	getMatchupBattle,
	getMatchups,
	getPairings,
	joinPicked,
	type Matchup,
	type Pairing,
	type Picked,
	type PickedUnit,
	pick,
} from "../matchups";
import type { ListCandidate, ListedUnit } from "../ranking";
import { getFight, NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { BattleDetachment } from "../types";
import { attachUnit, createUnit, getUnitName } from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const NO_DETACHMENTS = { attacker: [], defender: [] };
const RIFLES = { attacks: "2", skill: 3, strength: 4, ap: 1, damage: "1" };

/** Ten wounds for 80 points. */
const target = createUnit(createSquad({ id: "target", name: "Target" }));
const squad = createUnit(createSquad());
const strongSquad = createUnit(
	createSquad({
		id: "strong",
		name: "Strong squad",
		weapons: [
			createWeapon({
				profiles: [
					{ ...RIFLES, strength: 8, ap: 3, damage: "2", keywords: [] },
				],
			}),
		],
	}),
);

/** A character for the squads whose only weapon attacks so often. */
function createHero(name: string, attacks: string): Unit {
	return createLeader({
		id: name,
		name,
		weapons: [
			createWeapon({
				name: `${name}'s gun`,
				profiles: [{ ...RIFLES, attacks, keywords: [] }],
			}),
		],
	});
}

function alone(unit: ListCandidate["unit"]): ListCandidate {
	return { unit, characters: [] };
}

/** Has units shoot at the target, and names those that hurt it. */
function getNames(candidates: ListCandidate[], matchups: Matchup[]) {
	return matchups.map((matchup) => {
		const attacker = getMatchedAttacker(candidates, matchup);
		return attacker && getUnitName(attacker);
	});
}

describe("the fights of two lists", () => {
	const doctrines: BattleDetachment = {
		id: "doctrines",
		name: "Doctrines",
		army: "Faction",
		abilities: [
			{
				name: "Doctrine",
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
			},
		],
		enhancements: [],
	};
	const wall: BattleDetachment = {
		...doctrines,
		id: "wall",
		name: "Wall",
		abilities: [
			{
				name: "Wall",
				side: "defence",
				effects: [{ type: "invulnerable", value: 4 }],
			},
		],
	};

	test("have the detachments of both lists, and nothing else that the player would choose", () => {
		const detachments = { attacker: [doctrines], defender: [wall] };

		expect(getMatchupBattle(target, detachments, "melee")).toEqual({
			attacker: null,
			defender: target,
			attackType: "melee",
			situation: NO_SITUATION,
			stratagems: NO_STRATAGEMS,
			detachments,
		});
	});

	test("take the rules of the detachments of both lists into account", () => {
		const getShare = (attacker: BattleDetachment[], defender = attacker) => {
			const battle = getMatchupBattle(target, { attacker, defender }, "ranged");
			return getMatchups(battle, [alone(strongSquad)])[0]?.share ?? 0;
		};

		expect(getShare([doctrines], [])).toBeGreaterThan(getShare([]));
		expect(getShare([], [wall])).toBeLessThan(getShare([]));
	});
});

describe("what a unit does to one of another list", () => {
	const battle = getMatchupBattle(target, NO_DETACHMENTS, "ranged");

	test("is the average of the fight that it opens", () => {
		const candidates = [alone(squad)];
		const [matchup] = getMatchups(battle, candidates);
		const fight = getFight({ ...battle, attacker: squad });
		if (!matchup || !fight) throw new Error("There's no fight.");
		const { damage } = simulate(fight, 2_000);

		expect(getMatchedAttacker(candidates, matchup)).toBe(squad);
		expect(matchup.share).toBeCloseTo(damage.mean / 10);
		expect(matchup.points).toBeCloseTo((damage.mean / 10) * 80);
	});

	test("counts the wounds and the points of characters in the target too", () => {
		const led = attachUnit(
			createUnit(createSquad()),
			createLeader({ points: [{ models: 1, cost: 70 }] }),
		);
		const [matchup] = getMatchups(
			getMatchupBattle(led, NO_DETACHMENTS, "ranged"),
			[alone(squad)],
		);
		const [without] = getMatchups(
			getMatchupBattle(squad, NO_DETACHMENTS, "ranged"),
			[alone(squad)],
		);

		// The squad loses its models first, and has 10 of the 15 wounds.
		expect(matchup?.share).toBeCloseTo(((without?.share ?? 0) * 10) / 15, 2);
		expect(matchup?.points).toBeCloseTo(without?.points ?? 0, 0);
	});

	test("has no points if nobody knows what the target costs", () => {
		const custom = createUnit(createSquad({ points: [] }));
		const [matchup] = getMatchups(
			getMatchupBattle(custom, NO_DETACHMENTS, "ranged"),
			[alone(squad)],
		);

		expect(matchup?.points).toBeNull();
		expect(matchup?.share).toBeGreaterThan(0);
	});

	test("is left out if it can't attack", () => {
		const unarmed = createUnit(
			createSquad({
				name: "Unarmed",
				weapons: [createWeapon({ name: "Knife", type: "melee" })],
			}),
		);
		const candidates = [alone(unarmed), alone(squad)];

		expect(getNames(candidates, getMatchups(battle, candidates))).toEqual([
			"Squad",
		]);
	});
});

describe("a unit whose list doesn't say who joins it", () => {
	const battle = getMatchupBattle(target, NO_DETACHMENTS, "ranged");
	const weak = createUnit(createHero("Weak", "1"));
	const good = createUnit(createHero("Good", "9"));
	const idle = createUnit(
		createLeader({
			name: "Idle",
			weapons: [createWeapon({ name: "Knife", type: "melee" })],
		}),
	);

	test("attacks together with the character that adds the most damage", () => {
		const candidates = [{ unit: squad, characters: [weak, good, idle] }];
		const matchups = getMatchups(battle, candidates);

		expect(getNames(candidates, matchups)).toEqual(["Squad + Good"]);
	});

	test("knows every character that helps, the best one first", () => {
		const candidates = [{ unit: squad, characters: [weak, good, idle] }];
		const [matchup] = getMatchups(battle, candidates);

		expect(matchup?.characters).toEqual([1, 0]);
	});

	test("attacks alone if no character adds any", () => {
		const candidates = [{ unit: squad, characters: [idle] }];
		const matchups = getMatchups(battle, candidates);

		expect(getNames(candidates, matchups)).toEqual(["Squad"]);
	});
});

describe("the best units against a target", () => {
	const matchups: Matchup[] = [
		{ candidate: 0, characters: [], share: 0.2, points: 30 },
		{ candidate: 1, characters: [], share: 0.5, points: 20 },
		{ candidate: 2, characters: [], share: 0.4, points: null },
		{ candidate: 3, characters: [], share: 0.3, points: 30 },
	];
	const getBest = (measure: "share" | "points", count = 4) =>
		getBestMatchups(matchups, measure, count).map(({ candidate }) => candidate);

	test("destroy the largest share of it", () => {
		expect(getBest("share")).toEqual([1, 2, 3, 0]);
		expect(getBest("share", 2)).toEqual([1, 2]);
	});

	test("or the most points, and of those that destroy as many, the larger share", () => {
		expect(getBest("points")).toEqual([3, 0, 1, 2]);
	});
});

describe("the best targets of a unit", () => {
	// Candidate 0 can't hurt the third target, and candidate 1 only hurts the first.
	const matchups: Matchup[][] = [
		[
			{ candidate: 0, characters: [1], share: 0.9, points: 40 },
			{ candidate: 1, characters: [], share: 0.1, points: 5 },
		],
		[{ candidate: 0, characters: [], share: 0.5, points: 100 }],
		[],
	];
	const getTargets = (candidate: number, measure: "share" | "points") =>
		getBestMatchups(
			getPairings(matchups).filter(
				(pairing) => pairing.candidate === candidate,
			),
			measure,
			3,
		).map(({ target }) => target);

	test("are the ones that it destroys the most of", () => {
		expect(getTargets(0, "share")).toEqual([0, 1]);
		expect(getTargets(0, "points")).toEqual([1, 0]);
		expect(getTargets(1, "points")).toEqual([0]);
		expect(getTargets(2, "share")).toEqual([]);
	});

	test("come from the same fights as the best attackers", () => {
		expect(getPairings(matchups)).toEqual([
			{ candidate: 0, characters: [1], share: 0.9, points: 40, target: 0 },
			{ candidate: 1, characters: [], share: 0.1, points: 5, target: 0 },
			{ candidate: 0, characters: [], share: 0.5, points: 100, target: 1 },
		]);
	});
});

describe("how much is destroyed", () => {
	test("is a share of the wounds, or points", () => {
		expect(formatDestroyed({ share: 0.45, points: 38.4 }, "share")).toBe("45%");
		expect(formatDestroyed({ share: 0.45, points: 38.4 }, "points")).toBe("38");
	});

	test("isn't nothing if it's less than a point, and has no points without a price", () => {
		expect(formatDestroyed({ share: 0.004, points: 0.3 }, "points")).toBe("<1");
		expect(formatDestroyed({ share: 0.45, points: null }, "points")).toBe("–");
	});
});

describe("picking units to attack a target together", () => {
	const pair = (candidate: number, target = 0): Pairing => ({
		candidate,
		characters: [],
		share: 0.5,
		points: 40,
		target,
	});
	/** Presses the button of a unit after the other, of which the list has so many. */
	const press = (pairings: Pairing[], count: number) =>
		pairings.reduce<Picked | null>(
			(picked, pairing) => pick(picked, pairing, "ranged", count),
			null,
		);
	const getUnits = (picked: Picked | null) =>
		picked?.units.map(({ candidate }) => candidate);

	test("keeps the order in which the player does", () => {
		expect(press([pair(2), pair(0)], 1)).toEqual({
			target: 0,
			units: [
				{ candidate: 2, characters: [], type: "ranged" },
				{ candidate: 0, characters: [], type: "ranged" },
			],
		});
	});

	test("ends once the last one is pressed again", () => {
		expect(getUnits(press([pair(2), pair(0), pair(2)], 1))).toEqual([0]);
		expect(press([pair(2), pair(2)], 1)).toBeNull();
	});

	test("adds one more of a unit as long as the list has another one", () => {
		const twice = press([pair(1), pair(0), pair(1)], 2);

		expect(countPicked(twice, pair(1), "ranged")).toBe(2);
		expect(countPicked(twice, pair(0), "ranged")).toBe(1);
		expect(getUnits(pick(twice, pair(1), "ranged", 2))).toEqual([0]);
	});

	test("tells a unit that shoots from the same one that fights", () => {
		const shooting = press([pair(1)], 1);
		const both = pick(shooting, pair(1), "melee", 1);

		expect(countPicked(shooting, pair(1), "melee")).toBe(0);
		expect(both?.units.map(({ type }) => type)).toEqual(["ranged", "melee"]);
		expect(pick(both, pair(1), "ranged", 1)?.units).toEqual([
			{ candidate: 1, characters: [], type: "melee" },
		]);
	});

	test("starts over with another target", () => {
		const other = press([pair(1), pair(0), pair(1, 3)], 2);

		expect(other?.target).toBe(3);
		expect(getUnits(other)).toEqual([1]);
		expect(countPicked(other, pair(1), "ranged")).toBe(0);
	});

	test("stops at the most units that can attack one target", () => {
		const all = Array.from({ length: MAX_ATTACKERS }, (_, place) =>
			pair(place),
		);

		expect(getUnits(press([...all, pair(MAX_ATTACKERS)], 1))).toHaveLength(
			MAX_ATTACKERS,
		);
		// One that's picked already can still be removed.
		expect(getUnits(press([...all, pair(0)], 2))).toHaveLength(
			MAX_ATTACKERS - 1,
		);
	});
});

describe("the fight of the units that the player picked", () => {
	const battle = getMatchupBattle(target, NO_DETACHMENTS, "ranged");
	const weak = createUnit(createHero("Weak", "1"));
	const good = createUnit(createHero("Good", "9"));
	/** Two units and two characters that can join any of them, of which the list has one each unless it has more. */
	const getCandidates = (
		squads = 1,
		heroes = 1,
	): (ListedUnit & ListCandidate)[] => [
		{ unit: squad, count: squads, characters: [weak, good] },
		{ unit: strongSquad, count: 1, characters: [weak, good] },
		{ unit: weak, count: 1, characters: [] },
		{ unit: good, count: heroes, characters: [] },
	];
	/** A unit with the characters that help it, the best one first. */
	const picked = (
		candidate: number,
		type: PickedUnit["type"] = "ranged",
		characters = candidate < 2 ? [1, 0] : [],
	): PickedUnit => ({ candidate, type, characters });
	const getAttackers = (
		units: PickedUnit[],
		candidates = getCandidates(),
	): string[] =>
		getAttacks(joinPicked(battle, candidates, units)).map(
			({ attacker, attackType }) =>
				`${attacker && getUnitName(attacker)}, ${attackType}`,
		);

	test("is the one that a row opens if there's just one", () => {
		const candidates = getCandidates();
		const matchup = { candidate: 0, characters: [1, 0] };

		expect(joinPicked(battle, candidates, [picked(0)])).toEqual({
			...battle,
			attacker: getMatchedAttacker(candidates, matchup),
		});
	});

	test("has them attack the target in the order in which they were picked, and shoot before they fight", () => {
		expect(
			getAttackers([
				picked(3, "melee"),
				picked(1, "ranged", []),
				picked(0, "ranged", []),
			]),
		).toEqual(["Strong squad, ranged", "Squad, ranged", "Good, melee"]);
	});

	test("has a character join just one of them, and the next best one another", () => {
		expect(getAttackers([picked(1), picked(0)])).toEqual([
			"Strong squad + Good, ranged",
			"Squad + Weak, ranged",
		]);
		expect(getAttackers([picked(0), picked(0), picked(1)])).toEqual([
			"Squad + Good, ranged",
			"Squad + Weak, ranged",
			"Strong squad, ranged",
		]);
	});

	test("has as many characters as the list does", () => {
		const attack = joinPicked(battle, getCandidates(2, 2), [
			picked(0),
			picked(0),
		]);

		expect(nameAttackers(getAttacks(attack))).toBe("2× Squad + Good");
	});

	test("doesn't have a character join a unit if it attacks on its own", () => {
		expect(getAttackers([picked(0), picked(3)])).toEqual([
			"Squad + Weak, ranged",
			"Good, ranged",
		]);
	});

	test("keeps a unit together with its character if it shoots and then fights", () => {
		expect(getAttackers([picked(0), picked(0, "melee")])).toEqual([
			"Squad + Good, ranged",
			"Squad + Good, melee",
		]);
		// No character helps it to shoot here, but one is with it all the same.
		expect(
			getAttackers([picked(0, "ranged", []), picked(0, "melee", [0])]),
		).toEqual(["Squad + Weak, ranged", "Squad + Weak, melee"]);
	});
});
