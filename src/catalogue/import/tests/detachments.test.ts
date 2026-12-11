import { describe, expect, test } from "@jest/globals";
import {
	importDetachments,
	readArmyRule,
	readKeywordGrants,
} from "../detachments";

const ARMIES = new Map([["NEC", "Necrons"]]);

/** Reads the rule of a detachment, without the name that each of its abilities has. */
function read(description: string) {
	return readArmyRule("Rule", description).map(
		({ name, ...ability }) => ability,
	);
}

/** Reads the enhancements of a detachment from rows of the export. */
function readEnhancements(...rows: Record<string, string>[]) {
	const [detachment] = importDetachments(
		[{ id: "dynasty", faction_id: "NEC", name: "Awakened Dynasty" }],
		ARMIES,
		[],
		rows.map((row, index) => ({
			id: `${index + 1}`,
			detachment_id: "dynasty",
			name: "Veil of Darkness",
			cost: "20",
			upgrade: "false",
			...row,
		})),
	);
	return detachment?.enhancements;
}

test("only detachments of the regular game are imported, with their rules and enhancements", () => {
	const detachments = importDetachments(
		[
			{ id: "dynasty", faction_id: "NEC", name: "Awakened Dynasty" },
			{ id: "boarding", faction_id: "NEC", type: "Boarding Actions" },
		],
		ARMIES,
		[
			{
				detachment_id: "dynasty",
				name: "Command Protocols",
				description:
					"While a Necrons Character model is leading this unit, each time a model in this unit makes an attack, add 1 to the Hit roll.",
			},
		],
		[
			{
				id: "casket",
				detachment_id: "dynasty",
				name: "Nether-realm Casket",
				cost: "20",
				description:
					"NECRONS model only. While the bearer is leading a unit, models in that unit have the Stealth ability.",
			},
		],
	);

	expect(detachments).toEqual([
		{
			id: "dynasty",
			name: "Awakened Dynasty",
			army: "Necrons",
			abilities: [
				{
					name: "Command Protocols",
					side: "attack",
					effects: [{ type: "hitRoll", value: 1 }],
					leading: true,
					keywords: ["NECRONS CHARACTER"],
				},
			],
			enhancements: [
				{
					id: "casket",
					name: "Nether-realm Casket",
					cost: 20,
					keywords: ["NECRONS"],
					abilities: [
						{
							name: "Nether-realm Casket",
							side: "defence",
							effects: [{ type: "cover", when: { attack: "ranged" } }],
							leading: true,
						},
					],
				},
			],
		},
	]);
});

describe("rules of an army", () => {
	test("are for the units with the keywords that they name", () => {
		expect(
			read(
				"Imperial Knights models from your army have the Feel No Pain 6+ ability.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "feelNoPain", value: 6 }],
				keywords: ["IMPERIAL KNIGHTS"],
			},
		]);
	});

	test("leave out the units that they exclude", () => {
		expect(
			read(
				"Each time a NECRONS model (excluding Monster models) from your army makes an attack that targets a unit within range of one or more objective markers, add 1 to the Hit roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
				optional: true,
				keywords: ["NECRONS"],
				excluded: ["MONSTER"],
			},
		]);
	});

	test("can name keywords in lower case, or with several words", () => {
		expect(
			read("Friendly grav-assault units have 4+ InSv against ranged attacks."),
		).toMatchObject([{ keywords: ["GRAV-ASSAULT"] }]);
		expect(
			read(
				"Each time a Kabal or Blades for Hire model from your army makes an attack that targets a CHARACTER unit, that attack has [PRECISION].",
			),
		).toMatchObject([{ keywords: ["KABAL", "BLADES FOR HIRE"] }]);
	});

	test("are for every weapon unless they name one, but can be for psychic weapons", () => {
		expect(
			read(
				"Each time a Leagues of Votann model from your army makes an attack with a weapon that targets the closest eligible target: Re-roll a Wound roll of 1.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "rerollWounds", value: "ones" }],
				optional: true,
				keywords: ["LEAGUES OF VOTANN"],
			},
		]);
		expect(
			read(
				"Each time a THOUSAND SONS model from your army makes an attack with a Psychic weapon, add 1 to the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1, when: { psychic: true } }],
				keywords: ["THOUSAND SONS"],
			},
		]);
	});

	test("list what the units have", () => {
		expect(
			read("Friendly TECH-PRIEST models have: 4+ InSv. Feel No Pain 5+."),
		).toEqual([
			{
				side: "defence",
				effects: [
					{ type: "invulnerable", value: 4 },
					{ type: "feelNoPain", value: 5 },
				],
				keywords: ["TECH-PRIEST"],
			},
		]);
	});

	test("are for the friendly units that they help, not those that make it happen", () => {
		expect(
			read(
				"Add 2 to the Strength characteristic of weapons equipped by Destroyer Cult models from your army. The first time each turn that a DESTROYER CULT unit from your army makes attacks that destroy a unit, until the end of the turn, add 2 to the Strength characteristic of weapons equipped by friendly NECRONS models (excluding DESTROYER CULT units).",
			),
		).toMatchObject([
			{ keywords: ["DESTROYER CULT"] },
			{ optional: true, keywords: ["NECRONS"], excluded: ["DESTROYER CULT"] },
		]);
	});

	test("aren't for the friendly units that the units they're for have to be near", () => {
		expect(
			read(
				'Each time a Thousand Sons Vehicle unit from your army is selected to shoot or fight, apply one of the following when resolving those attacks: If that VEHICLE unit is within 6" of one or more friendly Thousand Sons Psyker models, you can re-roll one Hit roll, one Wound roll and one Damage roll. Otherwise, you can re-roll one Hit roll, one Wound roll or one Damage roll.',
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "limitedReroll", value: 1, rolls: ["hit"] },
					{ type: "limitedReroll", value: 1, rolls: ["wound"] },
					{ type: "limitedReroll", value: 1, rolls: ["damage"] },
				],
				optional: true,
				keywords: ["THOUSAND SONS VEHICLE"],
			},
			{
				side: "attack",
				effects: [
					{
						type: "limitedReroll",
						value: 1,
						rolls: ["hit", "wound", "damage"],
					},
				],
				optional: true,
				keywords: ["THOUSAND SONS VEHICLE"],
			},
		]);
	});

	test("are separate when the player has to choose one", () => {
		expect(
			read(
				"Each time an Aspect Warriors or Avatar of Khaine unit from your army is selected to shoot or fight, select one of the following abilities for it to gain until the end of the phase: Each time a model in this unit makes an attack, re-roll a Hit roll of 1. Each time a model in this unit makes an attack, re-roll a Wound roll of 1.",
			),
		).toMatchObject([
			{ effects: [{ type: "rerollHits", value: "ones" }], optional: true },
			{ effects: [{ type: "rerollWounds", value: "ones" }], optional: true },
		]);
		expect(
			read(
				"In your Command phase, select one of the following abilities. Until the start of your next Command phase, each Heretic Astartes Infantry unit from your army has that ability. Huron's Elite Each time a model in this unit makes an attack, add 1 to the Hit roll.",
			),
		).toMatchObject([
			{ optional: true, keywords: ["HERETIC ASTARTES INFANTRY"] },
		]);
	});

	test("don't mistake an enemy unit for one of the army's", () => {
		expect(
			read(
				"In your Command phase, select one enemy unit. Until the start of your next Command phase, each time a Noble, Lychguard or Triarch unit from your army makes an attack that targets that unit, add 1 to the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1 }],
				optional: true,
				keywords: ["NOBLE", "LYCHGUARD", "TRIARCH"],
			},
		]);
		expect(
			read(
				'Necrons Monster units from your army have the following ability: Distortion Fields (Aura): While an enemy unit is within 6" of this unit, it is unravelling. While an enemy unit is unravelling, each time an attack targets that unit, improve the Armour Penetration characteristic of that attack by 1.',
			),
		).toEqual([]);
	});

	test("give keywords to units", () => {
		expect(
			readKeywordGrants(
				"Friendly KELERMORPH/LOCUS/SANCTUS models have KILLER. Heretic Astartes Vehicle units from your army gain the Daemon keyword.",
			),
		).toEqual([
			{ keyword: "KILLER", keywords: ["KELERMORPH", "LOCUS", "SANCTUS"] },
			{ keyword: "DAEMON", keywords: ["HERETIC ASTARTES VEHICLE"] },
		]);
	});

	test("don't give abilities or keywords that the player chooses as keywords", () => {
		expect(
			readKeywordGrants(
				"Friendly HARLEQUINS units have Stealth. In the Muster Armies step, you can select one or more ASTRA MILITARUM TITANIC units from your army to gain the CHARACTER keyword.",
			),
		).toEqual([]);
	});
});

describe("enhancements", () => {
	test("are for the models that they name, and their upgrades for units", () => {
		expect(
			readEnhancements(
				{
					description:
						"NECRONS model (excluding Titanic models) only. The bearer has the Feel No Pain 4+ ability.",
				},
				{
					upgrade: "true",
					description:
						"Big Mek with Shokk Attack Gun model only. Each time this model makes a ranged attack, add 1 to the Wound roll.",
				},
			),
		).toMatchObject([
			{ id: "1", cost: 20, keywords: ["NECRONS"], excluded: ["TITANIC"] },
			{ id: "2", upgrade: true, keywords: ["BIG MEK"] },
		]);
	});

	test("are left out if they don't change a fight", () => {
		expect(
			readEnhancements({
				description:
					"NECRONS model only. At the end of your opponent's turn, you can place this unit in strategic reserves.",
			}),
		).toEqual([]);
	});

	test("have auras that reach the models of the bearer's unit with the keywords", () => {
		expect(
			readEnhancements({
				name: "Phasal Subjugator (Aura)",
				description:
					'NECRONS model only. While a friendly NECRONS unit (excluding CHARACTER units) is within 6" of the bearer, each time a model in that unit makes an attack, add 1 to the Hit roll.',
			}),
		).toEqual([
			{
				id: "1",
				name: "Phasal Subjugator",
				cost: 20,
				keywords: ["NECRONS"],
				abilities: [
					{
						name: "Phasal Subjugator",
						side: "attack",
						effects: [{ type: "hitRoll", value: 1 }],
						keywords: ["NECRONS"],
						excluded: ["CHARACTER"],
					},
				],
			},
		]);
	});

	test("don't make the bearer's unit worse with what they do to enemy units", () => {
		expect(
			readEnhancements({
				description:
					"NECRONS model only. At the start of your opponent's Shooting phase, select one enemy VEHICLE unit within 12\" of and visible to the bearer. That unit must take a Leadership test: if that test is passed, until the end of the phase, each time a model in that unit makes an attack, subtract 1 from the Hit roll.",
			}),
		).toEqual([]);
	});
});
