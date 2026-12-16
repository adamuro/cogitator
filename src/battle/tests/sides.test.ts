import { describe, expect, test } from "@jest/globals";
import type { Detachment, Stratagem } from "@/catalogue/types";
import { describeFight, rebuildFight } from "../share";
import { EMPTY_BATTLE, getSide, replaceSide } from "../sides";
import { NO_SITUATION } from "../simulation";
import type { Battle } from "../types";
import { createUnit, setModelCount, toggleModifier } from "../unit";
import { createSquad } from "./fixtures";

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
