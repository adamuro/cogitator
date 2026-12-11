import { describe, expect, test } from "@jest/globals";
import {
	importDetachments,
	importStratagems,
	readStratagem,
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

test("only detachments of the regular game are imported", () => {
	const armies = new Map([["SM", "Space Marines"]]);
	const detachments = importDetachments(
		[
			{ id: "gladius", faction_id: "SM", name: "Gladius Task Force" },
			{ id: "boarding", faction_id: "SM", type: "Boarding Actions" },
		],
		armies,
	);

	expect(detachments).toEqual([
		{ id: "gladius", name: "Gladius Task Force", army: "Space Marines" },
	]);
});

test("only stratagems that change attacks are imported", () => {
	const detachments = [{ id: "gladius", name: "Gladius", army: "SM" }];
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
