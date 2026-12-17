import { describe, expect, test } from "@jest/globals";
import type { Detachment, KeywordGrant, Unit } from "../../types";
import { getWeaponNames } from "../named-weapons";
import {
	importStratagems,
	type Known,
	linkHelped,
	readStratagem,
	readTargets,
} from "../stratagems";

/** A stratagem used on a unit of the player's army in their Shooting phase. */
function createRow(effect: string, row: Record<string, string> = {}) {
	return {
		id: "1",
		name: "ARMOUR OF CONTEMPT",
		cp_cost: "1",
		turn: "Your turn",
		phase: "Shooting phase",
		detachment_id: "gladius",
		description: `<b>WHEN:</b> Your Shooting phase.<br><br><b>TARGET:</b> One unit from your army.<br><br><b>EFFECT:</b> ${effect}<br><br><b>RESTRICTIONS:</b> You cannot select the same unit more than once per phase.`,
		...row,
	};
}

/** The effects of each version of a stratagem, by the side that they're on. */
function readVersions(effect: string) {
	return readStratagem(createRow(effect)).versions.map(({ cp, abilities }) => [
		cp,
		abilities.map(({ side, effects }) => [side, effects]),
	]);
}

test("reads when a stratagem can be used and what it costs", () => {
	const row = createRow("Your unit's attacks have [LETHAL HITS].", {
		name: "STORM OF FIRE AND FURY",
		cp_cost: "2",
		turn: "Opponent’s turn",
		phase: "Shooting or Fight phase",
	});

	expect(readStratagem(row)).toEqual({
		name: "Storm of Fire and Fury",
		turn: "opponent",
		attacks: ["ranged", "melee"],
		versions: [
			{
				cp: 2,
				abilities: [
					{
						name: "Storm of Fire and Fury",
						side: "attack",
						effects: [{ type: "keyword", value: "LETHAL HITS" }],
					},
				],
			},
		],
	});
});

describe("effects", () => {
	test("change the attacks of the unit that the stratagem targets", () => {
		expect(
			readVersions(
				"Until the end of the phase, each time a model in your unit makes an attack, add 1 to the Hit roll.",
			),
		).toEqual([[1, [["attack", [{ type: "hitRoll", value: 1 }]]]]]);
	});

	test("change the attacks that target it", () => {
		expect(
			readVersions(
				"Until the end of the phase, each time an enemy model makes an attack that targets your unit, subtract 1 from the Wound roll.",
			),
		).toEqual([[1, [["defence", [{ type: "woundRoll", value: -1 }]]]]]);
	});

	test("apply to the models of a unit with a keyword", () => {
		expect(
			readVersions(
				"Until the end of the phase, CULT MECHANICUS models in your unit have a 4+ invulnerable save.",
			),
		).toEqual([[1, [["defence", [{ type: "invulnerable", value: 4 }]]]]]);
	});

	test("apply to one of several units", () => {
		expect(
			readVersions(
				"Until the end of the phase, improve the Armour Penetration characteristic of weapons equipped by models in both of your units by 1.",
			),
		).toEqual([[1, [["attack", [{ type: "ap", value: 1 }]]]]]);
		expect(
			readVersions(
				"Until the end of the phase, models in those units can only make attacks that target that enemy unit. When doing so, each time such a model makes an attack, re-roll a Wound roll of 1.",
			),
		).toEqual([[1, [["attack", [{ type: "rerollWounds", value: "ones" }]]]]]);
	});

	test.each([
		[
			"Torrent weapons equipped by models in your unit have the [DEVASTATING WOUNDS] ability.",
			"attack",
			{
				type: "keyword",
				value: "DEVASTATING WOUNDS",
				when: { weapon: "TORRENT" },
			},
		],
		[
			"models in your unit have the Feel No Pain 5+ ability against attacks with an unmodified Damage characteristic of 1.",
			"defence",
			{ type: "feelNoPain", value: 5, when: { damage: 1 } },
		],
		[
			"each time a model in your unit makes an attack, on a Critical Wound, improve the Armour Penetration characteristic of that attack by 1.",
			"attack",
			{ type: "ap", value: 1, when: { criticalWound: true } },
		],
	])("can be only for some attacks: %s", (effect, side, expected) => {
		expect(readVersions(`Until the end of the phase, ${effect}`)).toEqual([
			[1, [[side, [expected]]]],
		]);
	});

	test.each([
		[
			"Ranged attacks that target your unit fail on an unmodified hit roll of 1-3.",
			"defence",
			[{ type: "lowestHit", value: 4, when: { attack: "ranged" } }],
		],
		[
			"Until the end of the phase, each time an invulnerable saving throw is made for a model in your unit, re-roll a saving throw of 1.",
			"defence",
			[{ type: "rerollInvulnerableSaves", value: "ones" }],
		],
		[
			"Until the end of the phase, your unit is treated as containing fewer than five models for the purpose of the [BLAST] ability.",
			"defence",
			[{ type: "lostKeyword", value: "BLAST" }],
		],
		[
			"Your unit's Torrent weapons: Do not have [Blast]. Have +1 A.",
			"attack",
			[
				{ type: "lostKeyword", value: "BLAST", when: { weapon: "TORRENT" } },
				{ type: "attacks", value: 1, when: { weapon: "TORRENT" } },
			],
		],
		[
			"Until the end of the phase, each time a model in your unit makes an attack, you can ignore any or all modifiers to that attack's Ballistic Skill, Weapon skill, Strength, Armour Penetration and Damage characteristics and/or any or all modifiers to the Hit roll.",
			"attack",
			[
				{ type: "ignoreHitModifiers" },
				{ type: "ignoreSkillModifiers" },
				{ type: "ignoreStrengthModifiers" },
				{ type: "ignoreApModifiers" },
				{ type: "ignoreDamageModifiers" },
			],
		],
		[
			"Until the end of the phase, your unit can ignore modifiers to your unit's: M. BS. Hit rolls and wound rolls.",
			"attack",
			[
				{ type: "ignoreHitModifiers" },
				{ type: "ignoreSkillModifiers" },
				{ type: "ignoreWoundModifiers" },
			],
		],
	])("can change how rolls work: %s", (effect, side, effects) => {
		expect(readVersions(effect)).toEqual([[1, [[side, effects]]]]);
	});

	test.each([
		"When an enemy model engaged with your unit selects targets, if that enemy model does not select your unit as the target of all of its attacks, that enemy model's attacks have: -1 to hit rolls.",
		"Until the end of the phase, while your unit has not already inflicted 6 wounds, your unit's attacks have [LETHAL HITS].",
		"Until the end of the phase, your unit's [RAPID FIRE] weapons have +1 to the value of that [RAPID FIRE].",
	])("are left out if a fight doesn't know when they apply: %s", (effect) => {
		expect(readVersions(effect)).toEqual([]);
	});

	test("leave out weapons with an ability that's excluded", () => {
		expect(
			readVersions(
				"Your unit's ranged attacks (excluding [BLAST] attacks) have [IGNORES COVER].",
			),
		).toEqual([
			[
				1,
				[
					[
						"attack",
						[
							{
								type: "keyword",
								value: "IGNORES COVER",
								when: { attack: "ranged", weapon: "NON-BLAST" },
							},
						],
					],
				],
			],
		]);
	});
});

describe("units that are engaged", () => {
	const readEngaged = (
		when: string,
		target: string,
		phase = "Shooting phase",
	) =>
		readStratagem(
			createRow("", {
				phase,
				description: `<b>WHEN:</b> ${when}<br><br><b>TARGET:</b> ${target}<br><br><b>EFFECT:</b> Your unit's attacks have [LETHAL HITS].`,
			}),
		).engaged;

	test("are the only ones that some stratagems are for, or the ones that they aren't for", () => {
		expect(
			readEngaged(
				"Your Shooting phase, when a friendly engaged TACTICUS unit is selected to shoot.",
				"That TACTICUS unit.",
			),
		).toBe(true);
		expect(
			readEngaged(
				"Your Shooting phase.",
				"One HERETIC ASTARTES unit from your army that is within Engagement Range of one or more enemy units.",
			),
		).toBe(true);
		expect(
			readEngaged(
				"Your Shooting phase.",
				"One friendly unengaged GRENADES unit.",
			),
		).toBe(false);
		expect(
			readEngaged(
				"Your Shooting phase.",
				"One GRENADES unit from your army that is not within Engagement Range of one or more enemy units.",
			),
		).toBe(false);
	});

	test("are the only ones that can use weapons with nothing but [CLOSE-QUARTERS]", () => {
		const read = (effect: string) => readStratagem(createRow(effect)).engaged;

		expect(
			read(
				"Until the end of the phase, ranged weapons equipped by models in your unit have the [PISTOL] ability.",
			),
		).toBe(true);
		expect(
			read("Your unit's ranged attacks have [CLOSE-QUARTERS] and [LANCE]."),
		).toBeUndefined();
	});

	test("don't matter for other stratagems, or in a fight", () => {
		expect(
			readEngaged("Your Shooting phase.", "One unit from your army."),
		).toBeUndefined();
		expect(
			readEngaged(
				"Fight phase.",
				"One friendly engaged TACTICUS unit.",
				"Fight phase",
			),
		).toBeUndefined();
	});

	test("can shoot without the penalty, and with Blast weapons", () => {
		expect(
			readVersions(
				"Until the end of the phase, when making ranged attacks with Blast weapons, models in your unit can target enemy units within Engagement Range of your unit (provided no other friendly units are also within Engagement Range of that enemy unit). In addition, until the end of the phase, your unit does not suffer the penalty to its Hit rolls for being within Engagement Range of one or more enemy units, but each time a model in your unit makes an attack with a Blast weapon that targets a unit within Engagement Range of your unit, on an unmodified Hit roll of 1, your unit suffers 1 mortal wound after all of its attacks have been resolved.",
			),
		).toEqual([
			[
				1,
				[
					[
						"attack",
						[
							{ type: "engagedBlast", when: { attack: "ranged" } },
							{ type: "noEngagedPenalty", when: { attack: "ranged" } },
						],
					],
				],
			],
		]);
	});
});

describe("protection against one enemy unit", () => {
	const isAgainstOne = (effect: string) =>
		readStratagem(createRow(effect)).againstOne;

	test("ends once that unit has attacked", () => {
		expect(
			isAgainstOne(
				"Until the attacking unit has finished making its attacks, each time an attack targets your unit, worsen the Armour Penetration characteristic of that attack by 1.",
			),
		).toBe(true);
		expect(
			isAgainstOne(
				"Until that enemy unit has attacked, your unit has the Feel No Pain 5+ ability.",
			),
		).toBe(true);
	});

	test("can be about the attacks of that unit", () => {
		expect(
			isAgainstOne(
				"Until the end of the phase, each time a model in that enemy unit makes an attack, subtract 1 from the Hit roll.",
			),
		).toBe(true);
	});

	test("isn't what protects a unit for the rest of the phase", () => {
		expect(
			isAgainstOne(
				"Until the end of the phase, each time an attack targets your unit, subtract 1 from the Wound roll.",
			),
		).toBeUndefined();
	});

	test("isn't what helps a unit that attacks", () => {
		expect(
			isAgainstOne(
				"Until that unit has attacked, your unit's attacks have [LETHAL HITS].",
			),
		).toBeUndefined();
	});
});

test("can change the Damage of an attack whose saving throw failed to 0", () => {
	expect(
		readVersions(
			"Change the Damage characteristic of that attack to 0. If you are using fast dice rolling, select one of those attacks you failed a saving throw for.",
		),
	).toEqual([[1, [["defence", [{ type: "zeroUnsavedDamage", value: 1 }]]]]]);
});

test("can re-roll one roll of each kind", () => {
	expect(
		readVersions(
			"Your unit's ranged attacks can: Re-roll one hit roll. Re-roll one wound roll. Re-roll one damage roll.",
		),
	).toEqual([
		[
			1,
			[
				[
					"attack",
					(["hit", "wound", "damage"] as const).map((roll) => ({
						type: "limitedReroll",
						value: 1,
						rolls: [roll],
						when: { attack: "ranged" },
					})),
				],
			],
		],
	]);
});

describe("mortal wounds", () => {
	const roll = (dice: string) =>
		`Select one enemy unit engaged with your unit. Roll ${dice}`;

	test.each([
		[
			"six D6: for each 4+, that enemy unit suffers 1 mortal wound (06.02).",
			{ value: 4, dice: 6 },
		],
		[
			"one D6 for each model in your unit that is within Engagement Range of that enemy unit: for each 3+, that enemy unit suffers one mortal wound.",
			{ value: 3, dice: "models" },
		],
		[
			"one D6 for each model in your unit engaged with that enemy unit: For each 2+, that enemy unit suffers 1 mortal wound (to a maximum of 6 mortal wounds).",
			{ value: 2, dice: "models", max: 6 },
		],
		[
			"a number of D6 equal to the <b>T</b> characteristic of that model: for each 1, your unit suffers 1 mortal wound; for each 5+, that enemy unit suffers 1 mortal wound (to a maximum of 6 mortal wounds per unit).",
			{ value: 5, dice: "toughness", max: 6, backfire: 1 },
		],
	])("are dealt by the dice in: Roll %s", (dice, expected) => {
		expect(readVersions(roll(dice))).toEqual([
			[1, [["attack", [{ type: "mortalWounds", ...expected }]]]],
		]);
	});

	test.each([
		[
			"one enemy <b>MONSTER</b> / <b>VEHICLE</b> unit engaged with your unit",
			"MONSTER/VEHICLE",
		],
		[
			"one enemy unit (excluding <b>MONSTERS</b> and <b>VEHICLES</b>) engaged with your unit",
			"NON-MONSTER/VEHICLE",
		],
	])("can only be for some targets: Select %s", (enemy, target) => {
		expect(
			readVersions(
				`Select ${enemy} and roll six D6: For each 4+, that enemy unit suffers 1 mortal wound.`,
			),
		).toEqual([
			[
				1,
				[
					[
						"attack",
						[{ type: "mortalWounds", value: 4, dice: 6, when: { target } }],
					],
				],
			],
		]);
	});

	test.each([
		// A trap for units that move there later.
		"When an enemy unit ends a move within range of that objective, roll one D6: On a 2+, that enemy unit suffers D6 mortal wounds.",
		// The unit is gone by then.
		"Roll eight D6: For each 4+, that enemy unit suffers 1 mortal wound. Then remove your unit from the battlefield.",
	])("are left out if they can't be told: %s", (effect) => {
		expect(readVersions(effect)).toEqual([]);
	});

	test("in the Charge phase go with melee attacks", () => {
		const effect = roll(
			"six D6: for each 4+, that enemy unit suffers 1 mortal wound.",
		);
		const read = (row: Record<string, string>) => {
			const { attacks, charged } = readStratagem(createRow(effect, row));
			return { attacks, charged };
		};

		expect(read({ phase: "Charge phase" })).toEqual({
			attacks: ["melee"],
			charged: true,
		});
		expect(read({ phase: "Charge phase", turn: "Opponent’s turn" })).toEqual({
			attacks: ["melee"],
		});
		expect(read({ phase: "Movement phase" })).toEqual({
			attacks: ["ranged", "melee"],
		});
	});
});

describe("versions for some kinds of units", () => {
	const known: Known = {
		keywords: ["KHORNE", "MONSTER", "WRAITHBLADES", "CULT MECHANICUS", "LOCUS"],
		weapons: new Map(),
	};
	const read = (effect: string, grants?: KeywordGrant[]) =>
		readStratagem(createRow(effect), known, grants).versions.map(
			({ keywords, excluded, abilities }) => ({
				keywords,
				excluded,
				effects: abilities.flatMap(({ effects }) => effects),
			}),
		);
	const lance = { type: "keyword", value: "LANCE", when: { attack: "melee" } };
	const ap = { type: "ap", value: 1 };

	test("add to what the stratagem does for the others", () => {
		expect(
			read(
				"Until the end of the phase, melee weapons equipped by models in your unit have the [LANCE] ability. If your unit has the Khorne keyword, until the end of the phase, improve the Armour Penetration characteristic of those weapons by 1 as well.",
			),
		).toEqual([
			{ excluded: ["KHORNE"], effects: [lance] },
			{
				keywords: ["KHORNE"],
				effects: [lance, { ...ap, when: { attack: "melee" } }],
			},
		]);
	});

	test("can be all that it does", () => {
		expect(
			read(
				"If your unit has the Khorne keyword, until the end of the phase, models in your unit have a 5+ invulnerable save. If your unit has the Monster keyword, until the end of the phase, models in your unit have a 4+ invulnerable save.",
			),
		).toEqual([
			{ keywords: ["KHORNE"], effects: [{ type: "invulnerable", value: 5 }] },
			{ keywords: ["MONSTER"], effects: [{ type: "invulnerable", value: 4 }] },
		]);
	});

	test("can replace what it does for the others", () => {
		expect(
			read(
				"Until the end of the phase, each time a model in your unit makes an attack, re-roll a Wound roll of 1. If your unit has the Khorne keyword, until the end of the phase, each time a model in your unit makes an attack, you can re-roll the Wound roll instead.",
			),
		).toEqual([
			{
				excluded: ["KHORNE"],
				effects: [{ type: "rerollWounds", value: "ones" }],
			},
			{
				keywords: ["KHORNE"],
				effects: [{ type: "rerollWounds", value: "failed" }],
			},
		]);
	});

	test("are up to the player if no datasheet has the keyword", () => {
		expect(
			read(
				"Your unit's attacks have [LANCE]. If your unit is a HALO OVERRIDE unit, your unit's attacks have +1 AP as well.",
			).map(({ keywords, excluded }) => ({ keywords, excluded })),
		).toEqual([{}, {}]);
	});

	test("use the keywords that the detachment gives", () => {
		const effect =
			"Your unit's attacks have [LANCE]. If your unit has the KILLER keyword, your unit's attacks have +1 AP as well.";
		const grant = { keyword: "KILLER", keywords: ["KELERMORPH", "LOCUS"] };

		expect(read(effect, [grant])[1]).toMatchObject({
			keywords: ["KELERMORPH", "LOCUS"],
		});
		// The player selects which of them have it, so it's the player who knows.
		expect(read(effect, [{ ...grant, selected: true }])[1]).toEqual({
			effects: [{ type: "keyword", value: "LANCE" }, ap],
		});
	});

	test("can roll other dice for mortal wounds", () => {
		const roll = { type: "mortalWounds", value: 4 };

		expect(
			read(
				"Select one enemy unit engaged with your unit, then roll one D6 for each model in your unit, or roll six D6 instead if your unit is a MONSTER unit: for each 4+, that enemy unit suffers 1 mortal wound.",
			),
		).toEqual([
			{ excluded: ["MONSTER"], effects: [{ ...roll, dice: "models" }] },
			{ keywords: ["MONSTER"], effects: [{ ...roll, dice: 6 }] },
		]);
	});

	test.each([
		[
			"Until the end of the phase, CULT MECHANICUS models in your unit have a 4+ invulnerable save.",
			["CULT MECHANICUS"],
		],
		[
			"Select one enemy unit engaged with your unit and roll one D6 for each WRAITHBLADES model in your unit: for each 3+, that enemy unit suffers 1 mortal wound.",
			["WRAITHBLADES"],
		],
	])("can be only for some models of a unit: %s", (effect, keywords) => {
		const { versions } = readStratagem(createRow(effect), known);

		expect(versions[0]?.abilities[0]).toMatchObject({ keywords, models: true });
	});
});

describe("stratagems that help other units", () => {
	const known: Known = {
		keywords: ["TYRANIDS", "HARVESTER", "DAMNED"],
		weapons: new Map(),
	};
	const attack =
		"each time a friendly TYRANIDS model makes an attack that targets the enemy unit that just destroyed your HARVESTER unit, add 1 to the Wound roll.";

	test("are for those units, and not for the one that they target", () => {
		const { keywords, versions } = readStratagem(
			createRow("", {
				description: `WHEN: Any phase. TARGET: One Harvester unit from your army that was just destroyed. EFFECT: Until the end of the battle, ${attack}`,
			}),
			known,
		);

		expect(keywords).toEqual(["TYRANIDS"]);
		expect(versions[0]?.abilities).toEqual([
			expect.objectContaining({
				side: "attack",
				effects: [{ type: "woundRoll", value: 1 }],
			}),
		]);
	});

	test("can leave out some of them", () => {
		expect(
			readStratagem(
				createRow(
					"Until the end of the phase, each time a TYRANIDS model (excluding HARVESTER models) from your army makes an attack that targets that enemy unit, add 1 to the Hit roll.",
				),
				known,
			),
		).toMatchObject({ keywords: ["TYRANIDS"], excluded: ["HARVESTER"] });
	});

	test("are linked to every unit of the army that they're for", () => {
		const row = {
			id: "broodguard",
			description: `TARGET: One Harvester unit. EFFECT: ${attack}`,
		};
		const createUnit = (keywords: string[], armies = ["Tyranids"]) =>
			({ keywords, armies, stratagems: ["other"] }) as unknown as Unit;
		const detachment = { id: "swarm", army: "Tyranids" } as Detachment;
		const stratagem = {
			...readStratagem(createRow(attack), known),
			id: row.id,
			detachment: detachment.id,
		};

		expect(
			linkHelped(
				[
					createUnit(["INFANTRY", "TYRANIDS"]),
					createUnit(["INFANTRY", "ORKS"]),
					createUnit(["INFANTRY", "TYRANIDS"], ["Genestealer Cults"]),
				],
				[detachment],
				[stratagem],
				[row],
			).map(({ stratagems }) => stratagems),
		).toEqual([["other", "broodguard"], ["other"], ["other"]]);
	});
});

describe("stratagems that name weapons", () => {
	test("are only for those", () => {
		const { versions } = readStratagem(
			createRow(
				"Until the end of the phase, your model's Wailing Doom ranged weapon has a Range characteristic of 18\" and a Damage characteristic of 8.",
			),
			{
				keywords: [],
				weapons: getWeaponNames([{ name: "The Wailing Doom" }]),
			},
		);

		expect(versions[0]?.abilities).toEqual([
			expect.objectContaining({
				effects: [{ type: "newDamage", value: 8, when: { attack: "ranged" } }],
				weapon: "The Wailing Doom",
			}),
		]);
	});
});

describe("mortal wounds of one roll", () => {
	const D3 = { type: "mortalWounds", dice: 1, wounds: "D3" };
	const effect =
		'Roll one D6 for each enemy unit within 6" of your unit, adding 1 to the result if your unit includes Castellan Crowe: on a 4+, that enemy unit suffers D3 mortal wounds.';

	test("have a stronger version for units that add to it", () => {
		expect(readVersions(effect)).toEqual([
			[1, [["attack", [{ ...D3, value: 4 }]]]],
			[1, [["attack", [{ ...D3, value: 3 }]]]],
		]);
	});

	test("come after the attacks at the end of the phase", () => {
		const { versions } = readStratagem(
			createRow("", {
				phase: "Fight phase",
				description: `WHEN: End of the Fight phase. TARGET: One unit from your army. EFFECT: ${effect}`,
			}),
		);

		expect(versions[0]?.abilities[0]?.effects).toEqual([
			{ ...D3, value: 4, after: "attacks" },
		]);
	});

	test.each([
		"Your opponent's Movement phase, just after an enemy unit ends a move.",
		"Any phase, just after a Shadow Legion unit from your army is destroyed.",
		"Fight phase, just after an enemy unit destroys a Character model from your army.",
	])("aren't part of a fight: %s", (when) => {
		const { versions } = readStratagem(
			createRow("", {
				description: `WHEN: ${when} TARGET: That unit. EFFECT: ${effect}`,
			}),
		);

		expect(versions).toEqual([]);
	});

	test("can be only for some of the units", () => {
		const { keywords, versions } = readStratagem(
			createRow(
				"Until the end of the turn, your unit is eligible to declare a charge in a turn in which it Fell Back. If it is an Anhrathe unit, also select one enemy unit, and roll six D6: for each 4+, that enemy unit suffers 1 mortal wound.",
				{ phase: "Movement phase" },
			),
		);

		expect(keywords).toEqual(["ANHRATHE"]);
		expect(versions).toHaveLength(1);
	});
});

describe("stratagems of earlier phases", () => {
	const hits = "your unit's attacks have +1 to hit rolls.";
	const read = (effect: string, phase: string, turn = "Your turn") => {
		const { attacks, turn: used } = readStratagem(
			createRow(effect, { phase, turn }),
		);
		return [used, attacks];
	};

	test.each([
		["Until the end of the turn", "Command phase", "own", ["ranged", "melee"]],
		[
			"Until the end of your next Fight phase",
			"Movement phase",
			"own",
			["ranged", "melee"],
		],
		[
			"Until the start of your next Command phase",
			"Command phase",
			"either",
			["ranged", "melee"],
		],
		[
			"Until the end of the battle round",
			"Command phase",
			"either",
			["ranged", "melee"],
		],
		["Until the end of the turn", "Charge phase", "own", ["melee"]],
		["Until the end of the phase", "Movement phase", "own", []],
	])("%s, used in the %s", (duration, phase, turn, attacks) => {
		expect(read(`${duration}, ${hits}`, phase)).toEqual([turn, attacks]);
	});

	test("don't last longer if they're used in the phase of the attacks", () => {
		expect(
			read(`Until the end of the turn, ${hits}`, "Shooting phase"),
		).toEqual(["own", ["ranged"]]);
	});

	test("are for the enemy's attacks if the unit has shot when they're used", () => {
		expect(
			readStratagem(
				createRow("", {
					description:
						"WHEN: Your Shooting phase, just after a unit from your army has shot. TARGET: That unit. EFFECT: Until the start of your next turn, your unit has the benefit of cover.",
				}),
			),
		).toMatchObject({ turn: "either", attacks: ["ranged", "melee"] });
	});

	test("do what they say for that long", () => {
		expect(
			readVersions(
				'Until the start of your next Command phase, your unit has: +1" M. +1 T. +1 Ld. +1 OC. +1 to hit rolls.',
			),
		).toEqual([
			[
				1,
				[
					["defence", [{ type: "toughness", value: 1 }]],
					["attack", [{ type: "hitRoll", value: 1 }]],
				],
			],
		]);
	});

	test("can be for units that charge because of them", () => {
		const stratagem = readStratagem(
			createRow(
				"Your unit can declare a charge. In addition, if it is a CALLIDUS ASSASSIN unit and it makes a Charge move as a result of this Stratagem, until the end of the turn, each time a model in your unit makes a melee attack, add 1 to the Wound roll.",
				{ phase: "Charge phase", turn: "Opponent’s turn" },
			),
		);

		expect(stratagem).toMatchObject({
			turn: "opponent",
			attacks: ["melee"],
			charged: true,
			keywords: ["CALLIDUS ASSASSIN"],
		});
	});

	test("can be a choice between effects", () => {
		const versions = readVersions(
			"Select one of the following effects: Improve the Ballistic Skill characteristic of ranged weapons equipped by models in this unit by 1. Improve the Attacks characteristic of Rapid Fire weapons equipped by models in this unit by 1. Improve the Save characteristic of models in this unit by 1. Until the start of your next turn, your unit has the benefit of that effect.",
		);

		expect(versions).toEqual([
			[
				1,
				[["attack", [{ type: "skill", value: 1, when: { attack: "ranged" } }]]],
			],
			[
				1,
				[
					[
						"attack",
						[{ type: "attacks", value: 1, when: { weapon: "RAPID FIRE" } }],
					],
				],
			],
			[1, [["defence", [{ type: "save", value: 1 }]]]],
		]);
	});

	test("can leave out some of the weapons", () => {
		const ranged = { attack: "ranged" };

		expect(
			readVersions(
				"Until the end of the battle round, ranged weapons equipped by models in your unit (excluding [ONE SHOT] weapons) have the [HAZARDOUS] ability, and each time a model in your unit makes a ranged attack, you can ignore any or all modifiers to the Hit roll.",
			),
		).toEqual([
			[
				1,
				[
					[
						"attack",
						[
							{
								type: "keyword",
								value: "HAZARDOUS",
								when: { ...ranged, weapon: "NON-ONE SHOT" },
							},
							{ type: "ignoreHitModifiers", when: ranged },
						],
					],
				],
			],
		]);
	});

	test("can give weapons another skill", () => {
		const when = { attack: "ranged" };

		expect(
			readVersions(
				"Until the start of your next Command phase, ranged weapons equipped by models in your unit have a Ballistic Skill characteristic of 3+ and the [IGNORES COVER] ability.",
			),
		).toEqual([
			[
				1,
				[
					[
						"attack",
						[
							{ type: "newSkill", value: 3, when },
							{ type: "keyword", value: "IGNORES COVER", when },
						],
					],
				],
			],
		]);
	});
});

test("can be only for the weapons that they name", () => {
	const when = { attack: "melee" };
	const { versions } = readStratagem(
		createRow(
			"Until the end of the phase, the Attacks characteristic of any armoured Feet melee weapons equipped by your model is 8, the Attacks characteristic of any titanic Feet melee weapons equipped by your model is 12, and improve the Armour Penetration characteristic of those weapons by 1.",
			{ name: "THUNDERSTOMP", phase: "Fight phase" },
		),
	);

	expect(versions).toEqual([
		{
			cp: 1,
			abilities: (
				[
					["Armoured feet", 8],
					["Titanic feet", 12],
				] as const
			).map(([weapon, value]) => ({
				name: "Thunderstomp",
				side: "attack",
				effects: [
					{ type: "newAttacks", value, when },
					{ type: "ap", value: 1, when },
				],
				weapon,
			})),
		},
	]);
});

test("can re-roll whichever roll they're used after", () => {
	const { versions } = readStratagem({
		name: "COMMAND RE-ROLL",
		cp_cost: "1",
		description:
			"<b>WHEN:</b> Any phase, just after you make one of the following rolls for a friendly unit or model:<br><ul><li><b>Advance roll</b></li><li><b>Damage roll</b></li><li><b>Hit roll</b></li><li><b>Save roll</b></li><li><b>Wound roll</b></li><li>A roll to determine the number of attacks generated with a weapon.</li></ul><br><b>TARGET:</b> That unit or model.<br><br><b>EFFECT:</b> You re-roll that roll. If you are rolling more than one dice together, select one of those dice to re-roll.",
	});
	const shared = { name: "Command Re-roll" };

	expect(versions).toEqual([
		{
			cp: 1,
			abilities: [
				{
					...shared,
					side: "attack",
					effects: [
						{
							type: "limitedReroll",
							value: 1,
							rolls: ["attacks", "hit", "wound", "damage"],
						},
					],
				},
				{
					...shared,
					side: "defence",
					effects: [{ type: "limitedReroll", value: 1, rolls: ["save"] }],
				},
			],
		},
	]);
});

test("can be for one character that the player selects", () => {
	const effect =
		"Select one <b>CHARACTER</b> model in your unit. Until the end of the phase, that model’s melee weapons have the [PRECISION] ability.";

	expect(readStratagem(createRow(effect)).forCharacter).toBe(true);
	expect(readVersions(effect)).toEqual([
		[
			1,
			[
				[
					"attack",
					[{ type: "keyword", value: "PRECISION", when: { attack: "melee" } }],
				],
			],
		],
	]);
});

test("can hide the unit, and others behind it", () => {
	expect(
		readVersions(
			"Until the end of the phase, each time an attack targets either your <b>SMOKE</b> unit, or a unit that is not <b>fully visible</b> to the attacking model because of one or more models in your <b>SMOKE</b> unit, the target has the <b>benefit of cover</b> against that attack (13.08).",
		),
	).toEqual([
		[1, [["defence", [{ type: "cover", when: { attack: "ranged" } }]]]],
	]);
});

describe("versions", () => {
	test("are the alternatives that the player chooses from", () => {
		const [lethal, sustained, both] = readVersions(
			"Your unit's attacks have: [LETHAL HITS]. Or: [SUSTAINED HITS 1]. Or: If your unit is entrenched, [LETHAL HITS] and [SUSTAINED HITS 1].",
		);

		expect(lethal).toEqual([
			1,
			[["attack", [{ type: "keyword", value: "LETHAL HITS" }]]],
		]);
		expect(sustained).toEqual([
			1,
			[["attack", [{ type: "keyword", value: "SUSTAINED HITS 1" }]]],
		]);
		expect(both).toEqual([
			1,
			[
				[
					"attack",
					[
						{ type: "keyword", value: "LETHAL HITS" },
						{ type: "keyword", value: "SUSTAINED HITS 1" },
					],
				],
			],
		]);
	});

	test("can cost more", () => {
		const versions = readVersions(
			"Attacks that target your unit with a S greater than your unit's T have -1 to wound rolls. +1CP Or: Attacks that target your unit have -1 to wound rolls.",
		);

		expect(versions.map(([cp]) => cp)).toEqual([1, 2]);
	});

	test("include the abilities that the player selects from", () => {
		const versions = readVersions(
			"Select either the [LETHAL HITS] or [SUSTAINED HITS 1] ability. Until the end of the phase, weapons equipped by models in your unit have the selected ability.",
		);

		expect(versions).toEqual([
			[1, [["attack", [{ type: "keyword", value: "LETHAL HITS" }]]]],
			[1, [["attack", [{ type: "keyword", value: "SUSTAINED HITS 1" }]]]],
		]);
	});

	test("are one or two of several abilities", () => {
		const versions = readVersions(
			"Select one of the following abilities, or select two of the following abilities if you removed an Aspect Shrine token during this usage of this Stratagem: [IGNORES COVER], [LETHAL HITS], [SUSTAINED HITS 1]. Until the end of the phase, weapons equipped by models in your unit have the selected abilities.",
		);

		expect(
			versions.map(([, abilities]) =>
				(abilities as [string, { value: string }[]][]).flatMap(([, effects]) =>
					effects.map(({ value }) => value),
				),
			),
		).toEqual([
			["IGNORES COVER"],
			["LETHAL HITS"],
			["SUSTAINED HITS 1"],
			["IGNORES COVER", "LETHAL HITS"],
			["IGNORES COVER", "SUSTAINED HITS 1"],
			["LETHAL HITS", "SUSTAINED HITS 1"],
		]);
	});

	test("replace an effect with a stronger one", () => {
		const versions = readVersions(
			"Until the end of the phase, each time a model in your unit makes an attack, re-roll a Hit roll of 1. If your unit is below its Starting Strength, you can re-roll the Hit roll instead.",
		);

		expect(versions).toEqual([
			[1, [["attack", [{ type: "rerollHits", value: "ones" }]]]],
			[1, [["attack", [{ type: "rerollHits", value: "failed" }]]]],
		]);
	});

	test("add effects to the base version", () => {
		const versions = readVersions(
			"Until the end of the phase, each time a model in your unit makes an attack, you can re-roll the Hit roll, and if your unit is Below Half-strength you can re-roll the Wound roll as well.",
		);

		expect(versions).toEqual([
			[1, [["attack", [{ type: "rerollHits", value: "failed" }]]]],
			[
				1,
				[
					["attack", [{ type: "rerollHits", value: "failed" }]],
					["attack", [{ type: "rerollWounds", value: "failed" }]],
				],
			],
		]);
	});
});

test("only stratagems that change attacks are imported", () => {
	const detachments = [
		{
			id: "gladius",
			name: "Gladius",
			army: "SM",
			abilities: [],
			enhancements: [],
		},
	];
	const effect = "Your unit's attacks have [LETHAL HITS].";
	const rows = [
		createRow(effect, { id: "shooting" }),
		createRow(effect, { id: "movement", phase: "Movement phase" }),
		createRow(effect, { id: "boarding", detachment_id: "boarding" }),
		createRow("Your unit can re-roll Charge rolls.", { id: "charge" }),
	];

	expect(importStratagems(rows, detachments).map(({ id }) => id)).toEqual([
		"shooting",
	]);
});

test("stratagems are in the order of their ids", () => {
	const effect = "Your unit's attacks have [LETHAL HITS].";
	const rows = ["03", "01", "02"].map((id) =>
		createRow(effect, { id, type: "Core Stratagem", detachment_id: "" }),
	);

	expect(importStratagems(rows, []).map(({ id }) => id)).toEqual([
		"01",
		"02",
		"03",
	]);
});

test("core stratagems are for every army, with the keywords of their units", () => {
	const effect = "Your unit's attacks have [LETHAL HITS].";
	const createCoreRow = (id: string, type: string, target: string) =>
		createRow(effect, {
			id,
			type,
			detachment_id: "",
			description: `<b>TARGET:</b> ${target}<br><br><b>EFFECT:</b> ${effect}`,
		});

	expect(
		importStratagems(
			[
				createCoreRow("all", "Core Stratagem", "That unit or model."),
				createCoreRow(
					"some",
					"Core Stratagem",
					"One friendly unengaged <b>EXPLOSIVES</b>/<b>GRENADES</b> unit that is eligible to shoot.",
				),
				createCoreRow("old", "Core – Wargear Stratagem", "That unit."),
			],
			[],
		).map(({ id, detachment, keywords }) => [id, detachment, keywords]),
	).toEqual([
		["all", undefined, undefined],
		["some", undefined, ["EXPLOSIVES", "GRENADES"]],
	]);
});

describe("targets", () => {
	test.each([
		[
			"One Drukhari or Harlequins unit from your army that has not been selected to fight this phase.",
			["DRUKHARI", "HARLEQUINS"],
		],
		[
			"That GENESTEALER CULTS MOUNTED / VEHICLE unit.",
			["GENESTEALER CULTS MOUNTED", "VEHICLE"],
		],
		[
			"One Astra Militarum and one GENESTEALER CULTS unit from your army.",
			["ASTRA MILITARUM", "GENESTEALER CULTS"],
		],
		[
			"Up to two Wracks units from your army, or one other Drukhari unit from your army.",
			["WRACKS", "DRUKHARI"],
		],
		[
			"One Heretic Astartes Infantry (excluding Damned units) or Heretic Astartes Mounted unit from your army.",
			["HERETIC ASTARTES INFANTRY", "HERETIC ASTARTES MOUNTED"],
		],
		["That unit.", []],
		["One unit from your army.", []],
	])('in "%s" are named by keywords', (target, keywords) => {
		expect(
			readTargets({
				description: `<b>WHEN:</b> When a friendly ORKS unit is selected to shoot.<br><b>TARGET:</b> ${target}<br><b>EFFECT:</b> Your NECRONS unit can shoot.`,
			}),
		).toEqual(keywords);
	});
});
