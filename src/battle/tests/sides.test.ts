import { describe, expect, test } from "@jest/globals";
import type { Detachment, Stratagem } from "@/catalogue/types";
import { switchRule } from "../detachments";
import { describeFight, rebuildFight } from "../share";
import {
	EMPTY_BATTLE,
	getSide,
	isNewUnit,
	organise,
	organiseAsList,
	replaceSide,
	setUnit,
} from "../sides";
import { NO_SITUATION } from "../simulation";
import type { Battle } from "../types";
import {
	attachUnit,
	createUnit,
	joinUnit,
	setModelCount,
	toggleModifier,
} from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const squad = createSquad();
const raiders = createSquad({ id: "raiders", name: "Raiders" });
const enemy = createSquad({ id: "enemy", name: "Enemy" });
const datasheets = byId([squad, raiders, enemy]);

const fire = createStratagem("fire");
const smoke = createStratagem("smoke");
const stratagems = byId([fire, smoke]);

const gladius = createDetachment("gladius");
const horde = createDetachment("horde");
const detachments = byId([gladius, horde]);

function byId<T extends { id: string }>(items: T[]): ReadonlyMap<string, T> {
	return new Map(items.map((item) => [item.id, item]));
}

function createStratagem(id: string): Stratagem {
	return {
		id,
		name: id,
		turn: "either",
		attacks: ["ranged", "melee"],
		versions: [{ cp: 1, abilities: [] }],
	};
}

function createDetachment(id: string): Detachment {
	return { id, name: id, army: "Faction", abilities: [], enhancements: [] };
}

/** A squad that charges an enemy of seven in cover, with something chosen in every part of both panels. */
function createBattle(): Battle {
	const target = createUnit(enemy, enemy.faction);
	const [trooper] = target.models;
	if (!trooper) throw new Error("The enemy has no models.");
	return {
		attacker: toggleModifier(createUnit(squad, squad.faction), "attack", {
			type: "hitRoll",
			value: 1,
		}),
		defender: setModelCount(target, trooper, 7),
		attackType: "melee",
		situation: { ...NO_SITUATION, charged: true, cover: true },
		stratagems: {
			attacker: { ...fire, version: 0 },
			defender: { ...smoke, version: 0 },
		},
		detachments: { attacker: [gladius], defender: [horde] },
	};
}

/** Saves one side the way that the app does, and opens it again. */
function save(side: Battle): Battle {
	const described = JSON.parse(
		JSON.stringify(describeFight(side, datasheets, stratagems, detachments)),
	);
	return rebuildFight(described, datasheets, stratagems, detachments);
}

const battle = createBattle();

test("a side has everything in its own panel, and nothing of the other one", () => {
	expect(getSide(battle, "attacker")).toEqual({
		...EMPTY_BATTLE,
		attacker: battle.attacker,
		attackType: "melee",
		situation: { ...NO_SITUATION, charged: true },
		stratagems: { attacker: battle.stratagems.attacker, defender: null },
		detachments: { attacker: [gladius], defender: [] },
	});
	expect(getSide(battle, "defender")).toEqual({
		...EMPTY_BATTLE,
		defender: battle.defender,
		situation: { ...NO_SITUATION, cover: true },
		stratagems: { attacker: null, defender: battle.stratagems.defender },
		detachments: { attacker: [], defender: [horde] },
	});
});

describe("a saved side", () => {
	const other: Battle = {
		...EMPTY_BATTLE,
		attacker: createUnit(raiders, raiders.faction),
		defender: createUnit(squad, squad.faction),
		situation: { ...NO_SITUATION, halfRange: true, targetEngaged: true },
	};

	test("is the same once it's opened again", () => {
		for (const side of ["attacker", "defender"] as const) {
			const part = getSide(battle, side);
			expect(save(part)).toEqual(JSON.parse(JSON.stringify(part)));
		}
	});

	test("attacks the defender that's there, which keeps everything that was chosen for it", () => {
		const opened = replaceSide(
			other,
			save(getSide(battle, "attacker")),
			"attacker",
		);

		expect(getSide(opened, "attacker")).toEqual(
			JSON.parse(JSON.stringify(getSide(battle, "attacker"))),
		);
		expect(getSide(opened, "defender")).toEqual(getSide(other, "defender"));

		const next = replaceSide(battle, getSide(other, "attacker"), "attacker");
		expect(getSide(next, "attacker")).toEqual(getSide(other, "attacker"));
		expect(getSide(next, "defender")).toEqual(getSide(battle, "defender"));
	});

	test("defends against the attacker that's there, which keeps its type of attack", () => {
		const next = replaceSide(battle, getSide(other, "defender"), "defender");

		expect(getSide(next, "attacker")).toEqual(getSide(battle, "attacker"));
		expect(next.attackType).toBe("melee");
		expect(next.situation).toEqual({
			...NO_SITUATION,
			charged: true,
			targetEngaged: true,
		});
	});
});

test("every attacker goes with the attacking side", () => {
	const other = getSide(
		{ ...EMPTY_BATTLE, attacker: createUnit(raiders, raiders.faction) },
		"attacker",
	);
	const several: Battle = { ...battle, others: [other] };

	expect(getSide(several, "attacker").others).toEqual([other]);
	expect("others" in getSide(several, "defender")).toBe(false);
	expect(replaceSide(several, EMPTY_BATTLE, "defender").others).toEqual([
		other,
	]);
	expect("others" in replaceSide(several, battle, "attacker")).toBe(false);
});

describe("another unit", () => {
	const guns = createUnit(
		createSquad({ id: "guns", name: "Guns", weapons: [createWeapon()] }),
	);
	const leader = createLeader();

	test("starts without a stratagem, and attacks in the way that it's better at", () => {
		const { attacker, attackType, stratagems, detachments } = setUnit(
			battle,
			"attacker",
			guns,
		);

		expect(attacker).toBe(guns);
		expect(attackType).toBe("ranged");
		expect(stratagems).toEqual({
			attacker: null,
			defender: battle.stratagems.defender,
		});
		expect(detachments).toBe(battle.detachments);
	});

	test("leaves the type of attack alone if it defends", () => {
		const next = setUnit(battle, "defender", guns);

		expect(next.attackType).toBe("melee");
		expect(next.stratagems).toEqual({
			attacker: battle.stratagems.attacker,
			defender: null,
		});
	});

	test("is still the same one with a character, or with another size", () => {
		const { attacker } = battle;
		if (!attacker) throw new Error("There's no attacker.");
		const led = attachUnit(attacker, leader);

		expect(isNewUnit(led, attacker)).toBe(false);
		expect(setUnit(battle, "attacker", led)).toEqual({
			...battle,
			attacker: led,
		});
		expect(isNewUnit(guns, attacker)).toBe(true);
		expect(isNewUnit(guns, null)).toBe(true);
	});

	test("that a character joins keeps the stratagem of the character", () => {
		const alone: Battle = { ...battle, attacker: createUnit(leader) };
		const joined = joinUnit(createUnit(leader), squad);

		expect(isNewUnit(joined, alone.attacker)).toBe(false);
		expect(setUnit(alone, "attacker", joined).stratagems).toEqual(
			battle.stratagems,
		);
	});
});

describe("another detachment", () => {
	const own: Battle = {
		...battle,
		stratagems: {
			attacker: { ...fire, version: 0, detachment: "gladius" },
			defender: { ...smoke, version: 0 },
		},
	};

	test("takes away a stratagem of the one before", () => {
		const { stratagems, detachments } = organise(own, "attacker", [horde]);

		expect(detachments).toEqual({ attacker: [horde], defender: [horde] });
		expect(stratagems).toEqual({
			attacker: null,
			defender: own.stratagems.defender,
		});
	});

	test("leaves the stratagem if the army can still use it", () => {
		expect(
			organise(own, "attacker", [gladius, horde]).stratagems.attacker,
		).toBe(own.stratagems.attacker);
		// Without a detachment, the player can choose stratagems from all of them.
		expect(organise(own, "attacker", []).stratagems.attacker).toBe(
			own.stratagems.attacker,
		);
		expect(organise(own, "defender", [gladius]).stratagems.defender).toBe(
			own.stratagems.defender,
		);
	});

	test("of a list keeps the rules that the player switched in those that the side had", () => {
		const doctrines: Detachment = {
			...gladius,
			abilities: [
				{
					name: "Doctrine",
					side: "attack",
					optional: true,
					effects: [{ type: "hitRoll", value: 1 }],
				},
			],
		};
		const switched = switchRule(doctrines, 0, true);
		const organised = organiseAsList(
			{ ...own, detachments: { attacker: [switched], defender: [horde] } },
			"attacker",
			[doctrines, horde],
		);

		expect(organised.detachments).toEqual({
			attacker: [switched, horde],
			defender: [horde],
		});
		expect(organised.stratagems).toBe(own.stratagems);
	});
});
