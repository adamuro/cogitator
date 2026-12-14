import { describe, expect, test } from "@jest/globals";
import type { Unit } from "../../types";
import { addArmyRules, importArmyRules, readRule } from "../army-rules";

/** A heading as the export marks up orders, plagues and the like. */
function heading(name: string): string {
	return `<p style="display:block" class="impact18">${name}</p>`;
}

function read(name: string, description: string, texts: string[] = []) {
	return readRule(name, description, () => texts);
}

function createUnit(id: string, faction: string): Unit {
	return {
		id,
		name: id,
		faction,
		armies: [faction],
		points: [],
		keywords: [],
		models: [],
		weapons: [],
		abilities: [],
		leads: [],
		stratagems: [],
	};
}

const DARK_PACTS =
	"If your Army Faction is HERETIC ASTARTES, each time a unit with this ability is selected to shoot or fight, it can make a Dark Pact. Then, select one of the following abilities for that unit’s weapons to gain until the end of the phase:<br><ul><li>[LETHAL HITS]</li><li>[SUSTAINED HITS 1]</li></ul>";
const ORDERS = [
	"If your Army Faction is ASTRA MILITARUM, Officer models with this ability can issue Orders. Each OFFICER’s datasheet will specify how many Orders it can issue in a battle round and which units are eligible to receive those Orders. Each time an Officer model issues an Order, select one of the Orders below, then select one eligible friendly unit.",
	heading("Move! Move! Move!"),
	'<p>Add 3" to the Move characteristic of models in this unit.</p>',
	heading("Take Aim!"),
	"<p>Improve the Ballistic Skill characteristic of ranged weapons equipped by models in this unit by 1.</p>",
	heading("Take Cover!"),
	"<p>Improve the Save characteristic of models in this unit by 1 (this cannot improve a model’s Save to better than 3+).</p>",
].join("");

describe("The rule of an army", () => {
	test("works for the units that have it, all the time unless it says otherwise", () => {
		const { rule, isShared } = read(
			"Aegis of the Emperor",
			"Friendly Adeptus Custodes units with this ability have Feel No Pain 5+ against mortal wounds.",
		);

		expect(rule).toEqual({
			name: "Aegis of the Emperor",
			abilities: [
				{
					name: "Aegis of the Emperor",
					side: "defence",
					effects: [{ type: "mortalFeelNoPain", value: 5 }],
				},
			],
			forAllies: true,
		});
		expect(isShared).toBe(false);
	});

	test("works for other units of the army if it names them by their keywords", () => {
		const { rule, isShared } = read(
			"Synapse",
			'If your Army Faction is TYRANIDS, while a TYRANIDS unit from your army is within 6" of one or more friendly Synapse models, that TYRANIDS unit is said to be within Synapse Range of your army. While a TYRANIDS unit from your army is within Synapse Range of your army:<ul><li>Each time that unit takes a Battle-shock test, take that test on 3D6 instead of 2D6.</li><li>Each time a model in that unit makes a melee attack, add 1 to the Strength characteristic of that attack.</li></ul>',
		);

		expect(rule.abilities).toEqual([
			{
				name: "Synapse",
				side: "attack",
				effects: [{ type: "strength", value: 1, when: { attack: "melee" } }],
				optional: true,
				keywords: ["TYRANIDS"],
			},
		]);
		expect(isShared).toBe(true);
	});

	test("can be a choice between weapon abilities", () => {
		const { rule } = read("Dark Pacts", DARK_PACTS);

		expect(rule.abilities).toMatchObject([
			{
				effects: [{ value: "LETHAL HITS" }],
				alternative: true,
				optional: true,
			},
			{
				effects: [{ value: "SUSTAINED HITS 1" }],
				alternative: true,
				optional: true,
			},
		]);
		// It asks for an army of its own, so allies don't have it.
		expect(rule).not.toHaveProperty("forAllies");
	});

	test("can be a choice of orders, for the units that officers can give them to", () => {
		const { rule, isShared } = read("Voice of Command", ORDERS, [
			"This OFFICER can issue up to 2 Orders to Regiment or GAUNT'S GHOSTS units.",
			"This Officer can issue 1 Order to a Squadron unit. This OFFICER can only issue the Take Aim! Order.",
			"This OFFICER can issue up to 3 Orders to: Regiment units Titanic units",
		]);
		const shared = {
			name: "Voice of Command",
			alternative: true,
			optional: true,
			keywords: ["GAUNT'S GHOSTS", "REGIMENT", "SQUADRON", "TITANIC"],
		};

		expect(rule.abilities).toEqual([
			{
				...shared,
				side: "attack",
				effects: [{ type: "skill", value: 1, when: { attack: "ranged" } }],
			},
			{
				...shared,
				side: "defence",
				effects: [{ type: "save", value: 1, best: 3 }],
			},
		]);
		expect(isShared).toBe(true);
	});

	test("can allow two of its parts at a time", () => {
		const { rule } = read(
			"Blessings of Khorne",
			[
				"If your Army Faction is WORLD EATERS, you can make a Blessings of Khorne roll. You can then use those dice to activate up to two Blessings of Khorne (see below).",
				heading("WARP BLADES"),
				"<p>Melee weapons equipped by models in this unit have the [LETHAL HITS] ability.</p>",
				heading("DECAPITATING STRIKES"),
				"<p>Each time a model in this unit makes a melee attack that targets an INFANTRY unit, that attack has the [DEVASTATING WOUNDS] ability.</p>",
			].join(""),
		);

		expect(rule).toMatchObject({
			limit: 2,
			abilities: [
				{ effects: [{ value: "LETHAL HITS" }], alternative: true },
				{
					effects: [
						{ value: "DEVASTATING WOUNDS", when: { target: "INFANTRY" } },
					],
					alternative: true,
				},
			],
		});
	});

	test("has parts that are used like stratagems, in their phase", () => {
		const { rule } = read(
			"Martial Ka’tah",
			[
				"While a friendly unit is readied, you can select one of the ka’tah abilities presented below for that unit to use.",
				'<div class="str11HeadBlock str11Name">SALVUS</div><div>KA’TAH ABILITY</div>',
				"<p>WHEN: Your Shooting phase, when a friendly readied unit is selected to shoot.</p><p>TARGET: That readied unit.</p><p>EFFECT: Your unit can ignore modifiers to your unit’s:</p><ul><li>BS.</li><li>Hit rolls and wound rolls.</li></ul>",
				'<div class="str11HeadBlock str11Name">KAPTARIS</div><div>KA’TAH ABILITY</div>',
				"<p>WHEN: Start of the Fight phase.</p><p>TARGET: One friendly readied unit.</p><p>EFFECT: Melee attacks that target your unit have -1 to hit rolls.</p>",
			].join(""),
		);
		const when = { attack: "ranged" };

		expect(rule.abilities).toEqual([
			{
				name: "Martial Ka'tah",
				side: "attack",
				effects: [
					{ type: "ignoreHitModifiers", when },
					{ type: "ignoreSkillModifiers", when },
					{ type: "ignoreWoundModifiers", when },
				],
				alternative: true,
				optional: true,
			},
			{
				name: "Martial Ka'tah",
				side: "defence",
				effects: [{ type: "hitRoll", value: -1, when: { attack: "melee" } }],
				alternative: true,
				optional: true,
			},
		]);
	});

	test("has parts that do more under other circumstances, which are another choice", () => {
		const { rule } = read(
			"Doctrina Imperatives",
			[
				"At the start of the battle round, you can select one of the Doctrina Imperatives below.",
				heading("Conqueror Imperative"),
				'<ul><li>Improve the Weapon Skill characteristic of melee weapons equipped by models in this unit by 1.</li><li>Each time a model in this unit makes an attack, if this unit has the BATTLELINE keyword and/or it is within 6" of one or more friendly ADEPTUS MECHANICUS BATTLELINE units, improve the Armour Penetration characteristic of that attack by 1.</li></ul>',
			].join(""),
		);
		const skill = { type: "skill", value: 1, when: { attack: "melee" } };

		expect(rule.abilities).toMatchObject([
			// Battleline units always get the rest too.
			{ effects: [skill], excluded: ["BATTLELINE"], alternative: true },
			{ effects: [skill, { type: "ap", value: 1 }], alternative: true },
		]);
		expect(rule.abilities[1]).not.toHaveProperty("excluded");
	});

	test("has sentences whose second half only works with the first", () => {
		const { rule } = read(
			"For the Greater Good",
			"If your Army Faction is T’AU EMPIRE, at the start of your Shooting phase you can select units from your army with this ability to become Observer units. Until the end of the phase, each time a model from your army in a Guided unit makes an attack that targets a Spotted unit, improve the Ballistic Skill characteristic of that attack by 1 and, if the Spotted unit was marked by an Observer unit that has the Markerlight keyword, that attack has the [IGNORES COVER] ability.",
		);
		const skill = { type: "skill", value: 1, when: { attack: "ranged" } };

		expect(rule.abilities).toMatchObject([
			{ effects: [skill], alternative: true, optional: true },
			{
				effects: [
					skill,
					{ value: "IGNORES COVER", when: { attack: "ranged" } },
				],
				alternative: true,
				optional: true,
			},
		]);
	});

	test("has parts with names of their own, unless one is chosen", () => {
		const { rule } = read(
			"Harbingers of Dread",
			[
				"If your Army Faction is CHAOS KNIGHTS, you can either select one of the other Dread abilities or randomly select two Dread abilities from those numbered 1-6 below.",
				'<div><span>DOOM</span><span><div class="cruD6wrap">2</div></span></div>',
				"<p>Each time a model in this unit makes an attack that targets a Battle-shocked unit, add 1 to the Wound roll.</p>",
			].join(""),
		);

		expect(rule.abilities).toEqual([
			{
				name: "Doom",
				side: "attack",
				effects: [{ type: "woundRoll", value: 1 }],
				optional: true,
			},
		]);
	});

	test("leaves out units with a keyword, where the rule does", () => {
		const { rule } = read(
			"Prioritised Efficiency",
			[
				"Leagues of Votann units from your army have one of two abilities: Hostile Acquisition or Fortify Takeover (see below).",
				"<p>Hostile Acquisition</p><ul><li>Each time a model in this unit makes an attack that targets an enemy unit within range of one or more objective markers, add 1 to the Hit roll.</li></ul>",
				"<p>Fortify Takeover</p><ul><li>Each time a model in this unit makes an attack that targets an enemy unit, if this unit is within range of one or more objective markers you control, add 1 to the Hit roll.</li><li>Each time an attack targets this unit, if the Strength characteristic of that attack is greater than this unit’s Toughness characteristic and this unit is not a VEHICLE, subtract 1 from the Wound roll.</li></ul>",
			].join(""),
		);

		// Both abilities do the same thing for the unit's attacks.
		expect(rule.abilities).toMatchObject([
			{ side: "attack", effects: [{ type: "hitRoll", value: 1 }] },
			{
				side: "defence",
				effects: [{ type: "woundRoll", value: -1, when: { stronger: true } }],
				excluded: ["VEHICLE"],
			},
		]);
		expect(rule.abilities[0]).not.toHaveProperty("excluded");
	});

	test("that weakens enemy units helps every unit of the army", () => {
		const { rule, isShared } = read(
			"Nurgle’s Gift (Aura)",
			[
				"If your Army Faction is DEATH GUARD, while an enemy unit is within Contagion Range of one or more Death Guard models from your army, it is Afflicted (see below).",
				'<span class="hi_custom">AFFLICTED</span><br>During the Declare Battle Formations step, select one of the Plagues below. Until the end of the battle, while an enemy unit is Afflicted, subtract 1 from the Toughness characteristic of models in that unit, and that unit has the effect of your chosen Plague.',
				heading("Skullsquirm Blight"),
				"<ul><li>Each time a model in this unit makes a ranged attack, enemy units have the benefit of cover against that attack.</li><li>Each time a model in this unit makes a melee attack, subtract 1 from the Hit roll.</li></ul>",
				heading("Rattlejoint Ague"),
				"<p>Worsen the Save characteristic of models in this unit by 1.</p>",
			].join(""),
		);
		const shared = { name: "Nurgle's Gift", alternative: true, optional: true };
		const lessTough = { type: "targetToughness", value: -1 };

		expect(rule.abilities).toEqual([
			{ ...shared, side: "attack", effects: [lessTough] },
			{
				...shared,
				side: "defence",
				effects: [
					{ type: "cover", when: { attack: "ranged" } },
					{ type: "hitRoll", value: -1, when: { attack: "melee" } },
				],
			},
			{
				...shared,
				side: "attack",
				effects: [lessTough, { type: "targetSave", value: -1 }],
			},
		]);
		expect(isShared).toBe(true);
	});
});

describe("The units of an army", () => {
	const abilities = [
		{ id: "pacts", name: "Dark Pacts", description: DARK_PACTS },
		{ id: "voice", name: "Voice of Command", description: ORDERS },
		{
			id: "battle-focus",
			name: "Battle Focus",
			description: "Units can make Agile Manoeuvres.",
		},
	];
	const give = (units: Unit[], links: Record<string, string>[]) =>
		Object.fromEntries(
			addArmyRules(units, importArmyRules(abilities, links), links).map(
				({ id, armyRules }) => [
					id,
					armyRules?.map(({ name, limit }) =>
						limit ? `${name} (${limit})` : name,
					),
				],
			),
		);

	test("have the rules of their datasheets that change a fight", () => {
		const link = { type: "Faction", ability_id: "pacts" };

		expect(
			give(
				[
					createUnit("legionaries", "Chaos"),
					createUnit("cultists", "Chaos"),
					createUnit("guardians", "Aeldari"),
				],
				[
					{ ...link, datasheet_id: "legionaries" },
					{
						type: "Faction",
						ability_id: "battle-focus",
						datasheet_id: "guardians",
					},
				],
			),
		).toEqual({
			legionaries: ["Dark Pacts"],
			cultists: undefined,
			guardians: undefined,
		});
	});

	test("share orders, of which some units can have two", () => {
		expect(
			give(
				[
					createUnit("castellan", "Guard"),
					createUnit("kasrkin", "Guard"),
					createUnit("troopers", "Guard"),
					createUnit("cultists", "Chaos"),
				],
				[
					{ type: "Faction", ability_id: "voice", datasheet_id: "castellan" },
					{
						type: "Datasheet",
						name: "ORDERS",
						description: "This OFFICER can issue 2 Orders to Regiment units.",
						datasheet_id: "castellan",
					},
					{
						type: "Datasheet",
						name: "Warrior Elite",
						description:
							"Once per battle round, you can select one Order to affect this unit, in addition to any other Orders issued to this unit by an Officer model this battle round.",
						datasheet_id: "kasrkin",
					},
				],
			),
		).toEqual({
			castellan: ["Voice of Command"],
			kasrkin: ["Voice of Command (2)"],
			troopers: ["Voice of Command"],
			cultists: undefined,
		});
	});

	test("can receive orders with a detachment that lets them", () => {
		const [rule] = importArmyRules(
			abilities,
			[
				{ type: "Faction", ability_id: "voice", datasheet_id: "commissar" },
				{
					type: "Datasheet",
					name: "Orders",
					description: "This OFFICER can issue 1 Order to a Regiment unit.",
					datasheet_id: "commissar",
				},
			],
			[
				{
					description:
						"Friendly COMMISSAR models can: Issue 1 Order to a friendly ABHUMAN unit. Friendly ASTRA MILITARUM units' ranged attacks have [IGNORES COVER].",
				},
			],
		);

		expect(rule?.rule.abilities[0]?.keywords).toEqual(["ABHUMAN", "REGIMENT"]);
	});
});
