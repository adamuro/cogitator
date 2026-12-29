import { describe, expect, test } from "@jest/globals";
import type { Detachment } from "../../types";
import {
	findSides,
	findUncountedAbilities,
	findUncountedRules,
} from "../uncounted";

describe("a rule that isn't counted", () => {
	test.each([
		"You can change one Hit roll for this unit to a 6.",
		"Improve the Damage characteristic of one of this unit's weapons for each token.",
		"For each token, you can re-roll one roll to determine the A of a weapon.",
		"This unit's attacks have [LETHAL HITS] while the moon is up.",
		"This unit's weapons have +1 A for each token.",
		"Select one enemy unit. For each token, it cannot have the benefit of cover.",
		"In your opponent's Fight phase, drop a bomb: for each token, one enemy unit suffers D3 mortal wounds.",
		'Select one enemy unit within 6" of this unit. For each token, it suffers D3 mortal wounds.',
		"Worsen the Save characteristic of models in that enemy unit for each token.",
		"While it has wounds remaining, halve the Attacks and Objective Control characteristics of this model.",
		"Worsen the BS and WS characteristics of its weapons for each token.",
	])("can be about the unit's own attacks: %s", (description) => {
		expect(findSides(description)).toEqual([{ side: "attack" }]);
	});

	test.each([
		"You can change one saving throw for this unit to a 6.",
		"Models in this unit have a better invulnerable save for each token.",
		"Models in this unit have a 4+ InSv for each token.",
		"Models in this unit have a better Feel No Pain for each token.",
		"Models in this unit have +1 T for each token.",
		"Use the T characteristic of most of the models in this unit.",
		"Each time an attack targets this unit, you can ignore one Wound roll.",
		"Each time an enemy unit targets this unit, it suffers 1 mortal wound for each token.",
	])("can be about the attacks that target it: %s", (description) => {
		expect(findSides(description)).toEqual([{ side: "defence" }]);
	});

	test("can be about both, of one type or of any", () => {
		const change = "you can change one Hit roll or saving throw to a 6.";

		expect(findSides(`Once per turn, ${change}`)).toEqual([
			{ side: "defence" },
			{ side: "attack" },
		]);
		expect(findSides(`In the Fight phase, ${change}`)).toEqual([
			{ side: "defence", attack: "melee" },
			{ side: "attack", attack: "melee" },
		]);
		expect(findSides(`When making ranged attacks, ${change}`)).toEqual([
			{ side: "defence", attack: "ranged" },
			{ side: "attack", attack: "ranged" },
		]);
		expect(
			findSides(`When making ranged attacks or melee attacks, ${change}`),
		).toEqual([{ side: "defence" }, { side: "attack" }]);
	});

	test.each([
		"This unit can move through walls.",
		"This unit's weapons have [ASSAULT].",
		"This unit can move with Stealth Battlesuits.",
		"This unit can move over an enemy unit. If it does, this unit suffers D3 mortal wounds.",
		"You can add 3 to a Deadly Demise roll, for which each enemy unit suffers 1 more mortal wound.",
		"This unit can move again. Example: This unit makes a Hit roll.",
	])("isn't named if it doesn't change a fight: %s", (description) => {
		expect(findSides(description)).toEqual([]);
	});

	test.each([
		"You can change one Hit roll for a friendly unit to a 6.",
		"Each time a model disembarks from this unit, you can change one of its Hit rolls to a 6.",
		"After this unit has shot, select one enemy unit. You can change one Hit roll against it to a 6.",
	])("can only help other units: %s", (description) => {
		expect(findSides(description)).toMatchObject([
			{ side: "attack", forOthers: true },
		]);
	});

	test.each([
		"A friendly unit can move. If it does, each time this unit makes an attack, you can change one Hit roll to a 6.",
		"This unit's attacks have [LETHAL HITS]. The attacks of friendly units have [LETHAL HITS].",
	])("can help this unit as well as others: %s", (description) => {
		expect(findSides(description)).toEqual([{ side: "attack" }]);
	});

	test("can help the unit that a character leads, or that's one of the friendly units it's for", () => {
		const change = "you can change one of its Hit rolls to a 6.";
		const aura = `While a friendly NECRONS unit is within 6" of this model, ${change}`;

		expect(
			findSides(
				`While this model is leading a unit, each time that unit makes an attack, ${change}`,
			),
		).toEqual([{ side: "attack" }]);
		expect(findSides(aura, { keywords: ["NECRONS"] })).toEqual([
			{ side: "attack" },
		]);
		expect(findSides(aura, { keywords: ["ORKS"] })).toEqual([
			{ side: "attack", forOthers: true },
		]);
	});
});

describe("the rules of a datasheet that aren't counted", () => {
	const TOKEN = {
		type: "Datasheet",
		name: "MOON TOKEN (Aura)",
		description: "You can change one Hit roll for this unit to a 6.",
	};
	const names = new Map([
		["deck", "Firing Deck"],
		["moon", "Moon Dance"],
	]);

	const find = (rows: Record<string, string>[], read: string[] = []) =>
		findUncountedAbilities(rows, names, read, []);

	test("are named like its abilities, once for all of its models", () => {
		expect(find([TOKEN, TOKEN])).toEqual([
			{ name: "Moon Token", side: "attack" },
		]);
	});

	test("aren't those that the import has read", () => {
		expect(find([TOKEN], ["Moon token"])).toEqual([]);
	});

	test("aren't core abilities, but for the weapons of a transport's passengers", () => {
		const core = { ...TOKEN, type: "Core" };

		expect(
			find([
				{ ...core, ability_id: "deck", parameter: "6" },
				{ ...core, ability_id: "moon" },
			]),
		).toEqual([{ name: "Firing Deck 6", side: "attack", attack: "ranged" }]);
	});

	test("aren't abilities of weapons that the simulation knows", () => {
		const profile = { ...TOKEN, type: "Wargear profile" };

		expect(
			find([
				{ ...profile, name: "Hazardous" },
				{ ...profile, name: "Moonlit" },
			]),
		).toEqual([{ name: "Moonlit", side: "attack" }]);
	});
});

describe("the rules of a detachment that aren't counted", () => {
	const HOST: Detachment = {
		id: "host",
		name: "Moon Host",
		army: "Aeldari",
		abilities: [],
		enhancements: [],
	};
	const CHANGE = "you can change one Hit roll to a 6.";

	/** The rules of the detachment that a table of the export has with these rows. */
	function find(
		table: "Detachment_abilities" | "Enhancements" | "Stratagems",
		...rows: Record<string, string>[]
	) {
		return findUncountedRules(HOST, [], {
			Detachment_abilities: [],
			Enhancements: [],
			Stratagems: [],
			[table]: rows.map((row) => ({ detachment_id: "host", ...row })),
		});
	}

	test("are for the units that each part of them names", () => {
		expect(
			find("Detachment_abilities", {
				name: "Moonlight",
				description: `Each time an AELDARI PSYKER unit from your army fights, ${CHANGE} Each time an attack targets an AELDARI VEHICLE unit from your army, ignore the first Wound roll.`,
			}),
		).toEqual([
			{
				name: "Moonlight",
				side: "attack",
				keywords: ["AELDARI PSYKER"],
			},
			{
				name: "Moonlight",
				side: "defence",
				keywords: ["AELDARI VEHICLE"],
			},
		]);
	});

	test("include its enhancements, which only characters can have unless they're upgrades", () => {
		const bearer = { keywords: ["AELDARI"], models: true };

		expect(
			find(
				"Enhancements",
				{
					id: "1",
					name: "Moonstone (Aura)",
					description: `AELDARI model equipped with a moon blade only. Once per battle, ${CHANGE}`,
				},
				{
					id: "2",
					name: "Moonmap",
					description: `AELDARI model only. Each time a friendly AELDARI unit shoots, ${CHANGE}`,
				},
				{
					id: "3",
					name: "Moonsails",
					upgrade: "true",
					description: `AELDARI VEHICLE model only. Once per battle, ${CHANGE}`,
				},
				{
					id: "4",
					name: "Moonguard",
					description: `AELDARI INFANTRY unit only. Once per battle, ${CHANGE}`,
				},
			),
		).toEqual([
			{ name: "Moonstone", side: "attack", ...bearer, enhancement: true },
			{
				name: "Moonmap",
				side: "attack",
				forOthers: true,
				...bearer,
				enhancement: true,
			},
			{
				name: "Moonsails",
				side: "attack",
				keywords: ["AELDARI VEHICLE"],
				models: true,
			},
			{ name: "Moonguard", side: "attack", keywords: ["AELDARI INFANTRY"] },
		]);
	});

	test("include its stratagems, whose ids the units have that they can target", () => {
		const findStratagem = (when: string, effect: string) =>
			find("Stratagems", {
				id: "7",
				name: "LIGHT OF THE MOON",
				description: `<b>WHEN:</b> ${when}<br><b>TARGET:</b> One AELDARI PSYKER unit from your army.<br><b>EFFECT:</b> ${effect}`,
			});
		const light = { name: "Light of the Moon", stratagem: "7" };

		expect(
			findStratagem(
				"Your Shooting phase.",
				"A friendly unit can move. Until the end of the phase, your AELDARI unit's attacks can change one Hit roll to a 6.",
			),
		).toEqual([{ ...light, side: "attack", attack: "ranged" }]);
		// Whatever changes the attacks of the enemy unit protects the one that they target.
		expect(
			findStratagem(
				"Fight phase, just after an enemy unit has selected its targets.",
				"Change one of that unit's Hit rolls to a 1.",
			),
		).toEqual([{ ...light, side: "defence", attack: "melee" }]);
		// Once it has shot, it's too late for its own attacks.
		expect(
			findStratagem(
				"Your Shooting phase, just after a friendly unit has shot.",
				"Select one enemy unit. Attacks that target it can change one Hit roll to a 6.",
			),
		).toEqual([
			{ ...light, side: "attack", attack: "ranged", forOthers: true },
		]);
	});

	test("aren't those that the import has read, or those of other detachments", () => {
		const rule = {
			id: "1",
			detachment_id: "host",
			name: "Moonlight",
			description: `AELDARI model only. Once per battle, ${CHANGE}`,
		};
		const read = { id: "1", name: "Moonlight", cost: 0, abilities: [] };
		const ability = { name: "Moonlight", side: "attack", effects: [] } as const;

		expect(
			findUncountedRules(
				{
					...HOST,
					abilities: [{ ...ability, effects: [] }],
					enhancements: [read],
				},
				[
					{
						id: "2",
						name: "Moonlight",
						turn: "own",
						attacks: [],
						versions: [],
					},
				],
				{
					Detachment_abilities: [rule],
					Enhancements: [rule, { ...rule, id: "3", detachment_id: "court" }],
					Stratagems: [
						{
							...rule,
							id: "2",
							description: `<b>WHEN:</b> Fight phase.<br><b>TARGET:</b> One unit.<br><b>EFFECT:</b> Once, ${CHANGE}`,
						},
					],
				},
			),
		).toEqual([]);
	});
});
