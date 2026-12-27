import { describe, expect, test } from "@jest/globals";
import type { Stratagem, Unit } from "@/catalogue/types";
import { NO_DETACHMENTS } from "../detachments";
import {
	describeFight,
	getFightAddress,
	getFightPath,
	isSharedFight,
	openFight,
	readFightHash,
	readFightPath,
	rebuildFight,
	shareFight,
} from "../share";
import { getSide } from "../sides";
import { NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { Battle } from "../types";
import {
	attachUnit,
	createCustomUnit,
	createWeapon as createCustomWeapon,
	createUnit,
	setModelCount,
	setWeaponCount,
	toggleModifier,
} from "../unit";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

const squad = createSquad();
const leader = createLeader();
const enemy = createSquad({ id: "enemy", name: "Enemy" });
const datasheets = byId([squad, leader, enemy]);

const fire: Stratagem = {
	id: "fire",
	name: "Storm of Fire",
	turn: "own",
	attacks: ["ranged", "melee"],
	detachment: "gladius",
	versions: [
		{ cp: 1, abilities: [] },
		{ cp: 2, abilities: [] },
	],
};
/** A stratagem for one character, which every army can use. */
const challenge: Stratagem = {
	id: "challenge",
	name: "Epic Challenge",
	turn: "either",
	attacks: ["melee"],
	forCharacter: true,
	versions: [{ cp: 1, abilities: [] }],
};
const stratagems = byId([fire, challenge]);

function byId<T extends { id: string }>(items: T[]): ReadonlyMap<string, T> {
	return new Map(items.map((item) => [item.id, item]));
}

function createBattle(battle: Partial<Battle> = {}): Battle {
	return {
		attacker: createUnit(squad, squad.faction),
		defender: createUnit(enemy, enemy.faction),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
		...battle,
	};
}

/** The fight as a link would carry it, with nothing but JSON. */
function share(battle: Battle) {
	return JSON.parse(
		JSON.stringify(describeFight(battle, datasheets, stratagems)),
	);
}

/** A fight in which the player changed a bit of everything. */
function createChangedBattle(): Battle {
	let attacker = attachUnit(createUnit(squad, "Allies"), leader);
	const [trooper] = attacker.models;
	if (trooper) attacker = setModelCount(attacker, trooper, 8);
	attacker = setWeaponCount(attacker, getWeapon(attacker, "Rifle"), 3);
	attacker = toggleModifier(attacker, "attack", { type: "hitRoll", value: 1 });
	attacker = {
		...attacker,
		weapons: [
			{ ...createCustomWeapon(attacker, "melee"), extra: 2 },
			...attacker.weapons,
		],
	};
	return createBattle({
		attacker,
		defender: createCustomUnit("Gun line"),
		attackType: "melee",
		situation: { ...NO_SITUATION, cover: true },
		stratagems: { attacker: { ...fire, version: 1 }, defender: null },
	});
}

describe("A shared fight", () => {
	test("is described by its datasheets alone when nothing else changed", () => {
		expect(share(createBattle())).toEqual({
			v: 1,
			u: [["squad"], ["enemy"]],
			g: [null, null],
		});
	});

	test("keeps the army of a unit that was chosen as an ally", () => {
		const attacker = createUnit(squad, "Allies");
		expect(share(createBattle({ attacker })).x).toEqual({
			attacker: { army: "Allies" },
		});
	});

	test("opens as it was, with everything that the player changed", () => {
		const battle = createChangedBattle();
		expect(rebuildFight(share(battle), datasheets, stratagems)).toEqual(
			JSON.parse(JSON.stringify(battle)),
		);
	});

	test("keeps the character that a stratagem is for", () => {
		const attacker = attachUnit(createUnit(squad, squad.faction), leader);
		const model = attacker.models.find(({ character }) => character)?.id;
		const used = { ...challenge, version: 0, model };
		const battle = createBattle({
			attacker,
			stratagems: { attacker: used, defender: null },
		});

		expect(model).toBeDefined();
		expect(
			rebuildFight(share(battle), datasheets, stratagems).stratagems.attacker,
		).toEqual(used);
	});

	test("opens with the latest rules, but keeps what the player chose", () => {
		let attacker = createUnit(squad, squad.faction);
		const [trooper] = attacker.models;
		if (trooper) attacker = setModelCount(attacker, trooper, 8);
		attacker = setWeaponCount(attacker, getWeapon(attacker, "Knife"), 2);
		const shared = share(createBattle({ attacker }));

		const updated = createSquad({
			points: [{ models: 5, cost: 90 }],
			models: [{ ...squad.models[0], maxCount: 20 } as Unit["models"][number]],
			// A new weapon has taken the place of the knife, so the knives that were chosen don't fit it.
			weapons: [createWeapon(), createWeapon({ name: "Axe", type: "melee" })],
		});
		const opened = rebuildFight(
			shared,
			byId([updated, enemy]),
			stratagems,
		).attacker;
		expect(opened?.parts[0]?.points).toEqual([{ models: 5, cost: 90 }]);
		expect(opened?.models[0]).toMatchObject({ count: 8, maxCount: 20 });
		expect(opened && getWeapon(opened, "Axe").extra).toBe(0);
	});

	test("can't be opened without its datasheets", () => {
		expect(() =>
			rebuildFight(share(createBattle()), byId([enemy]), stratagems),
		).toThrow();
	});
});

describe("A shared fight with several attackers", () => {
	const changed = getSide(createChangedBattle(), "attacker");
	const battle = createBattle({
		others: [
			changed,
			getSide(createBattle({ attackType: "melee" }), "attacker"),
		],
	});

	test("opens as it was, with everything about each of them", async () => {
		const code = await shareFight(battle, datasheets, stratagems);
		expect(await openFight(code, datasheets, stratagems)).toEqual(
			JSON.parse(JSON.stringify(battle)),
		);
	});

	test("describes each of them like a fight with just that side", () => {
		expect(share(battle).a).toEqual([
			share(changed),
			{
				v: 1,
				u: [["squad"], null],
				g: [null, null],
				x: { attackType: "melee" },
			},
		]);
	});

	test("only takes attackers from the list of them, without anything else", () => {
		const { a, ...shared } = share(battle);
		const others = { others: [[{ attacker: null }]] };

		expect(
			rebuildFight({ ...shared, x: others }, datasheets, stratagems),
		).toEqual(JSON.parse(JSON.stringify(createBattle())));
		const [other] =
			rebuildFight(
				{ ...shared, a: [share(createBattle())] },
				datasheets,
				stratagems,
			).others ?? [];
		expect(other?.attacker).not.toBeNull();
		expect(other?.defender).toBeNull();
	});

	test("has to have an attacker in every place, and no more than there's room for", () => {
		const shared = share(battle);
		const [other] = shared.a;
		const isValid = (a: unknown) => isSharedFight({ ...shared, a });

		expect(isSharedFight(shared)).toBe(true);
		expect(isValid(Array.from({ length: 7 }, () => other))).toBe(true);
		expect(isValid(Array.from({ length: 8 }, () => other))).toBe(false);
		expect(isValid([{ ...other, u: [null, ["squad"]] }])).toBe(false);
		expect(isValid([{ ...other, a: [other] }])).toBe(false);
		expect(isValid([{ ...other, g: "fire" }])).toBe(false);
		expect(isValid({})).toBe(false);
	});
});

describe("A link to a fight", () => {
	test("opens the fight that it was made for", async () => {
		const battle = createChangedBattle();
		const code = await shareFight(battle, datasheets, stratagems);
		expect(code).toMatch(/^[\w-]+$/);
		expect(await openFight(code, datasheets, stratagems)).toEqual(
			JSON.parse(JSON.stringify(battle)),
		);
	});

	test("stays short when only a few things changed", async () => {
		let attacker = createUnit(squad, squad.faction);
		const [trooper] = attacker.models;
		if (trooper) attacker = setModelCount(attacker, trooper, 10);
		const code = await shareFight(
			createBattle({ attacker }),
			datasheets,
			stratagems,
		);
		expect(code.length).toBeLessThan(150);
	});

	test("can't be opened if it's broken", async () => {
		await expect(openFight("broken", datasheets, stratagems)).rejects.toThrow();
	});

	test("has the code of the fight in its address", async () => {
		const code = await shareFight(
			createChangedBattle(),
			datasheets,
			stratagems,
		);
		expect(readFightPath(getFightPath(code))).toBe(code);
	});

	test("is only an address with a code after /fight/", () => {
		expect(readFightPath("/")).toBeUndefined();
		expect(readFightPath("/fight/")).toBeUndefined();
		expect(readFightPath("/fight/abc/opengraph-image")).toBeUndefined();
		expect(readFightPath("/privacy")).toBeUndefined();
	});
});

describe("The address of the first page", () => {
	test("opens a fight with the code of a link to it", () => {
		const address = new URL(getFightAddress("a-b_c"), "https://example.com");
		expect(address.pathname).toBe("/");
		expect(readFightHash(address.hash)).toBe("a-b_c");
	});

	test("opens none otherwise", () => {
		for (const hash of ["", "#", "#fight", "#fight=", "#other=a-b_c"]) {
			expect(readFightHash(hash)).toBeUndefined();
		}
	});
});
