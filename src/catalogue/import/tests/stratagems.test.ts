import { describe, expect, test } from "@jest/globals";
import { importStratagems, readStratagem, readTargets } from "../stratagems";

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
		"Until the end of the phase, Torrent weapons equipped by models in your unit have the [DEVASTATING WOUNDS] ability.",
		"Until the end of the phase, models in your unit have the Feel No Pain 5+ ability against attacks with an unmodified Damage characteristic of 1.",
		"Until the end of the phase, each time a model in your unit makes an attack, on a Critical Wound, improve the Armour Penetration characteristic of that attack by 1.",
		"When an enemy model engaged with your unit selects targets, if that enemy model does not select your unit as the target of all of its attacks, that enemy model's attacks have: -1 to hit rolls.",
	])("are left out if they only apply to some attacks: %s", (effect) => {
		expect(readVersions(effect)).toEqual([]);
	});

	test("don't include abilities that are excluded", () => {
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
								when: { attack: "ranged" },
							},
						],
					],
				],
			],
		]);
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
		// How many dice there are depends on what the unit is.
		roll(
			"one D6 for each model in your unit, or roll six D6 instead if your unit is a MONSTER unit: for each 4+, that enemy unit suffers 1 mortal wound.",
		),
		// One roll decides about all of them.
		roll("one D6: On a 2+, that enemy unit suffers D3 mortal wounds."),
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
		expect(read({ phase: "Movement phase" })).toEqual({ attacks: [] });
	});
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
