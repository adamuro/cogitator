import { describe, expect, test } from "@jest/globals";
import type { UncountedDetachmentRule, Unit } from "@/catalogue/types";
import type { BattleDetachment } from "../types";
import { listUncountedAbilities, listUncountedRules } from "../uncounted";
import { attachUnit, createCustomUnit, createUnit } from "../unit";
import { createLeader, createSquad } from "./fixtures";

const SQUAD = createSquad({
	stratagems: ["dare"],
	uncounted: [
		{ name: "Lucky Token", side: "attack" },
		{ name: "Sniper", side: "attack", attack: "ranged" },
		{ name: "Duellist", side: "attack", attack: "melee" },
		{ name: "Marked Target", side: "attack", forOthers: true },
		{ name: "Dodge", side: "defence", attack: "melee" },
	],
});
const LEADER = createLeader({
	uncounted: [
		{ name: "Lucky Token", side: "attack" },
		{ name: "Brilliance", side: "attack" },
	],
});

const squad = createUnit(SQUAD);
const ledSquad = attachUnit(squad, LEADER);
const datasheets = toMap(SQUAD, LEADER);

function toMap(...units: Unit[]): ReadonlyMap<string, Unit> {
	return new Map(units.map((unit) => [unit.id, unit]));
}

describe("the abilities of a unit that aren't counted", () => {
	test("are named if they can change its side of the fight", () => {
		const list = (role: Parameters<typeof listUncountedAbilities>[2]) =>
			listUncountedAbilities(squad, datasheets, role);

		expect(list({ side: "attack", attackType: "ranged" })).toEqual([
			"Lucky Token",
			"Sniper",
		]);
		expect(list({ side: "attack", attackType: "melee" })).toEqual([
			"Lucky Token",
			"Duellist",
		]);
		expect(list({ side: "defence", attackType: "ranged" })).toEqual([]);
		// A defender can be attacked in both ways.
		expect(list({ side: "defence" })).toEqual(["Dodge"]);
	});

	test("include those of its characters, and what all of them have is named once", () => {
		expect(
			listUncountedAbilities(ledSquad, datasheets, {
				side: "attack",
				attackType: "ranged",
			}),
		).toEqual(["Lucky Token", "Sniper", "Brilliance"]);
	});

	test("include those for other units only if there are any in the fight", () => {
		const role = { side: "attack", attackType: "ranged" } as const;

		expect(
			listUncountedAbilities(squad, datasheets, { ...role, hasOthers: true }),
		).toEqual(["Lucky Token", "Sniper", "Marked Target"]);
	});

	test("aren't known of custom units", () => {
		expect(
			listUncountedAbilities(createCustomUnit("Statue"), datasheets, {
				side: "attack",
			}),
		).toEqual([]);
	});
});

describe("the rules of its detachments that aren't counted", () => {
	const ATTACK = { side: "attack", attackType: "ranged" } as const;

	function organise(
		...uncounted: Partial<UncountedDetachmentRule>[]
	): BattleDetachment[] {
		return [
			{
				id: "host",
				name: "Host",
				army: "Faction",
				abilities: [],
				enhancements: [],
				uncounted: uncounted.map((rule) => ({
					name: "Fate",
					side: "attack",
					...rule,
				})),
			},
		];
	}
	const list = (
		unit: typeof squad,
		...rules: Partial<UncountedDetachmentRule>[]
	) => listUncountedRules(unit, organise(...rules), datasheets, ATTACK);

	test("are named for the units that they're for", () => {
		expect(list(squad, {})).toEqual(["Fate"]);
		expect(list(squad, { keywords: ["INFANTRY"] })).toEqual(["Fate"]);
		expect(list(squad, { keywords: ["VEHICLE"] })).toEqual([]);
		expect(list(squad, { excluded: ["INFANTRY"] })).toEqual([]);
		expect(list(squad, { side: "defence" })).toEqual([]);
	});

	test("include enhancements for units with a character who can have one", () => {
		const enhancement = {
			keywords: ["INFANTRY"],
			models: true,
			enhancement: true,
		};
		const hero = { ...LEADER, keywords: [...LEADER.keywords, "EPIC HERO"] };

		expect(list(squad, enhancement)).toEqual([]);
		expect(list(ledSquad, enhancement)).toEqual(["Fate"]);
		expect(list(ledSquad, { ...enhancement, keywords: ["VEHICLE"] })).toEqual(
			[],
		);
		expect(list(attachUnit(squad, hero), enhancement)).toEqual([]);
	});

	test("include the stratagems that can target the unit", () => {
		expect(list(squad, { stratagem: "dare" })).toEqual(["Fate"]);
		expect(list(squad, { stratagem: "flee" })).toEqual([]);
		// The unit that a character leads can be targeted with them too.
		expect(list(ledSquad, { stratagem: "dare" })).toEqual(["Fate"]);
	});
});
