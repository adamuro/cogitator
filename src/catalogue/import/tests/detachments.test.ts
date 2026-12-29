import { describe, expect, test } from "@jest/globals";
import type { Effect, LimitedRoll } from "@/simulation/effects";
import {
	importDetachments,
	readArmyRule,
	readKeywordGrants,
} from "../detachments";
import { getWeaponNames, type WeaponNames } from "../named-weapons";

const ARMIES = new Map([["NEC", "Necrons"]]);

const MISSION_TACTICS =
	"Friendly KILL TEAM units with this ability have the following abilities: Furor Tactics: If the devastator doctrine is active for your unit, your unit's attacks have [SUSTAINED HITS 1]. Malleus Tactics: If the tactical doctrine is active for your unit, your unit's attacks have [LETHAL HITS]. Purgatus Tactics: If the assault doctrine is active for your unit, your unit's attacks that target an enemy unit within 9\" of this unit have [PRECISION].";

/** Reads the rule of a detachment, without the name that each of its abilities has. */
function read(description: string) {
	return readArmyRule("Rule", description).map(
		({ name, ...ability }) => ability,
	);
}

/** Reads an enhancement that can name these weapons. */
function readEnhancement(description: string, weapons: WeaponNames) {
	const [detachment] = importDetachments(
		[{ id: "dynasty", faction_id: "NEC", name: "Awakened Dynasty" }],
		ARMIES,
		[],
		[{ id: "1", detachment_id: "dynasty", name: "Veil", description }],
		[],
		weapons,
	);
	return detachment?.enhancements[0];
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
					models: true,
				},
			],
			enhancements: [
				{
					id: "casket",
					name: "Nether-realm Casket",
					cost: 20,
					keywords: ["NECRONS"],
					models: true,
					abilities: [
						{
							name: "Nether-realm Casket",
							side: "defence",
							effects: [{ type: "stealth", when: { attack: "ranged" } }],
							leading: true,
						},
					],
				},
			],
		},
	]);
});

describe("the rules of an army", () => {
	const pacts = { id: "pacts", name: "Dark Pacts", abilities: [] };
	const importRule = (description: string) =>
		importDetachments(
			[{ id: "dynasty", faction_id: "NEC", name: "Awakened Dynasty" }],
			ARMIES,
			[{ detachment_id: "dynasty", name: "Slaves to None", description }],
			[],
			[pacts],
		)[0];

	test("can be lost with a detachment, or be a part of its own rule", () => {
		expect(
			importRule(
				"HERETIC ASTARTES models from your army lose the Dark Pacts ability. Ranged weapons equipped by HERETIC ASTARTES models from your army have the [ASSAULT] ability.",
			)?.loses,
		).toEqual(["Dark Pacts"]);
		expect(
			importRule(
				"Each time a unit with one of these keywords gains a weapon ability as the result of a Dark Pact and does not fail the resulting Leadership test, until the end of the phase, that unit gains the associated ability below.",
			)?.loses,
		).toEqual(["Dark Pacts"]);
		// Their units change between two abilities, rather than losing either for good.
		expect(
			importRule(
				"If you do, LEAGUES OF VOTANN units from your army lose the Hostile Acquisition ability and gain the Fortify Takeover ability, or vice versa.",
			),
		).not.toHaveProperty("loses");
	});

	test("can be given to other units by a detachment", () => {
		expect(
			importRule(
				"SHADOW LEGION TZEENTCH units only. This unit has Stealth. SHADOW LEGION UNDIVIDED units only. This unit has the Dark Pacts army rule, even though your Army Faction is not HERETIC ASTARTES.",
			)?.gains,
		).toEqual([{ ...pacts, keywords: ["SHADOW LEGION UNDIVIDED"] }]);
		expect(
			importRule(
				"BLOOD LEGIONS units from your army gain the Dark Pacts ability.",
			)?.gains,
		).toEqual([{ ...pacts, keywords: ["BLOOD LEGIONS"] }]);
		// Not every ability that units gain is the rule of an army.
		expect(
			importRule(
				"NECRONS units from your army have the Feel No Pain 6+ ability.",
			),
		).not.toHaveProperty("gains");
	});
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
				models: true,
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
				models: true,
			},
		]);
	});

	test("are for whole units or only for the models with the keywords, as they say", () => {
		expect(read("Friendly HARLEQUINS units have Stealth.")).toEqual([
			expect.not.objectContaining({ models: true }),
		]);
		expect(
			read(
				"While a Death Guard Character model is leading a unit, models in that unit have the Feel No Pain 6+ ability.",
			),
		).toEqual([expect.objectContaining({ leading: true, models: true })]);
		expect(
			read(
				"Adeptus Custodes Character models from your army have the Feel No Pain 5+ ability.",
			),
		).toEqual([expect.objectContaining({ models: true })]);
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
				models: true,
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
				models: true,
			},
		]);
	});

	test("let units shoot while they're engaged, but not with every weapon", () => {
		expect(
			read(
				"Each time an Astra Militarum Titanic or Astra Militarum Squadron unit from your army is selected to shoot, models in that unit can target enemy units within Engagement Range of that unit (including with Blast weapons), provided no other friendly units are also within Engagement Range of that enemy unit. When doing so, such models do not suffer the penalty to their Hit rolls for being within Engagement Range of one or more enemy units (excluding attacks made with Indirect Fire weapons).",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "engagedBlast", when: { attack: "ranged" } },
					{
						type: "noEngagedPenalty",
						when: { attack: "ranged", weapon: "NON-INDIRECT FIRE" },
					},
				],
				keywords: ["ASTRA MILITARUM TITANIC", "ASTRA MILITARUM SQUADRON"],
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
				models: true,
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

	test('are for the units that they say again, as in "that ADEPTUS MECHANICUS unit\'s attacks"', () => {
		expect(
			read(
				"Friendly IMPERIAL KNIGHTS models have the following ability: Assisted Targeting (Aura): While a friendly ADEPTUS MECHANICUS unit is within 6\" of this model, that ADEPTUS MECHANICUS unit's ranged attacks have: +1 BS. [HEAVY].",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "skill", value: 1, when: { attack: "ranged" } },
					{ type: "keyword", value: "HEAVY", when: { attack: "ranged" } },
				],
				optional: true,
				keywords: ["ADEPTUS MECHANICUS"],
			},
		]);
	});

	test("are for the selected units, rather than others in the same sentence", () => {
		expect(
			read(
				"You can select one friendly Genestealer Cults unit and one friendly Tyranids unit. If you do, that GENESTEALER CULTS unit from your army suffers D3+1 mortal wounds and until the start of your next Movement phase, each time a model in the selected TYRANIDS unit makes an attack, add 1 to the Hit roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
				optional: true,
				keywords: ["TYRANIDS"],
			},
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
				alternative: true,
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
				alternative: true,
				keywords: ["THOUSAND SONS VEHICLE"],
			},
		]);
	});

	test("are alternatives when the player has to choose one", () => {
		expect(
			read(
				"Each time an Aspect Warriors or Avatar of Khaine unit from your army is selected to shoot or fight, select one of the following abilities for it to gain until the end of the phase: Each time a model in this unit makes an attack, re-roll a Hit roll of 1. Each time a model in this unit makes an attack, re-roll a Wound roll of 1.",
			),
		).toMatchObject([
			{
				effects: [{ type: "rerollHits", value: "ones" }],
				optional: true,
				alternative: true,
			},
			{
				effects: [{ type: "rerollWounds", value: "ones" }],
				optional: true,
				alternative: true,
			},
		]);
		// Even if each is a sentence about the units of its own.
		expect(
			read(
				"At the start of your Command phase, you can select one of the Mission Tactics listed below. While this Mission Tactic is active, weapons equipped by DEATHWATCH units from your army have the [SUSTAINED HITS 1] ability. While this Mission Tactic is active, weapons equipped by DEATHWATCH units from your army have the [LETHAL HITS] ability.",
			),
		).toMatchObject([
			{ effects: [{ value: "SUSTAINED HITS 1" }], alternative: true },
			{ effects: [{ value: "LETHAL HITS" }], alternative: true },
		]);
	});

	test("are alternatives in a single sentence or a list", () => {
		for (const description of [
			"Each time an Emperor's Children unit from your army is selected to fight, select one of the abilities below. While resolving those attacks, melee weapons equipped by models in that unit have that ability: [LETHAL HITS] [SUSTAINED HITS 1]",
			"When a friendly EMPEROR'S CHILDREN unit is selected to fight, select either the [LETHAL HITS] or [SUSTAINED HITS 1] ability. Until the end of the phase, melee weapons equipped by models in this unit have the selected ability.",
			"When a friendly EMPEROR'S CHILDREN unit is selected to fight, that unit's melee attacks can have: [LETHAL HITS]. Or: [SUSTAINED HITS 1].",
		]) {
			expect(read(description)).toMatchObject([
				{ effects: [{ value: "LETHAL HITS" }], alternative: true },
				{ effects: [{ value: "SUSTAINED HITS 1" }], alternative: true },
			]);
		}
	});

	test("are alternatives when one replaces the other", () => {
		expect(
			read(
				"Each time a model in a GREY KNIGHTS unit from your army makes an attack, re-roll a Hit roll of 1. If that unit is wholly within your army's Hallowed Ground, you can re-roll the Hit roll instead.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "rerollHits", value: "ones" }],
				alternative: true,
				keywords: ["GREY KNIGHTS"],
			},
			{
				side: "attack",
				effects: [{ type: "rerollHits", value: "failed" }],
				optional: true,
				alternative: true,
				keywords: ["GREY KNIGHTS"],
			},
		]);
	});

	test("are alternatives when each needs another doctrine or imperative to be active", () => {
		expect(read(MISSION_TACTICS)).toMatchObject([
			{ effects: [{ value: "SUSTAINED HITS 1" }], alternative: true },
			{ effects: [{ value: "LETHAL HITS" }], alternative: true },
			{ effects: [{ value: "PRECISION" }], alternative: true },
		]);
		expect(
			read(
				"Each time a model in a Skitarii unit from your army makes an attack: If the Protector Imperative is active for that unit, re-roll a Hit roll of 1. If the Conqueror Imperative is active for that unit, re-roll a Wound roll of 1.",
			),
		).toMatchObject([
			{ effects: [{ type: "rerollHits" }], alternative: true },
			{ effects: [{ type: "rerollWounds" }], alternative: true },
		]);
	});

	test("are alternatives for marks, each for the units without another", () => {
		const choice = {
			side: "attack",
			optional: true,
			alternative: true,
			keywords: ["HERETIC ASTARTES"],
		};
		expect(
			read(
				"When you select a HERETIC ASTARTES unit to include in your army, if that unit is not an EPIC HERO and does not already have one of the following keywords, you must select one for that unit and note it on your Army Roster: KHORNE. NURGLE, CHAOS UNDIVIDED. Each time a unit with one of these keywords gains a weapon ability as the result of a Dark Pact, that unit gains the associated ability below. UNITS THAT GAINED [LETHAL HITS] KHORNE: Each time a model in this unit makes a melee attack, an unmodified Hit roll of 5+ scores a Critical Hit. CHAOS UNDIVIDED: Each time a model in this unit makes an attack, re-roll a Hit roll of 1. UNITS THAT GAINED [SUSTAINED HITS 1] NURGLE: Each time a model in this unit makes a ranged attack, an unmodified Hit roll of 5+ scores a Critical Hit. RESTRICTIONS You cannot select the KHORNE keyword for a Psyker unit.",
			),
		).toEqual([
			{
				...choice,
				effects: [
					{ type: "keyword", value: "LETHAL HITS" },
					{ type: "criticalHits", value: 5, when: { attack: "melee" } },
				],
				excluded: ["NURGLE", "CHAOS UNDIVIDED", "PSYKER"],
			},
			{
				...choice,
				effects: [
					{ type: "keyword", value: "LETHAL HITS" },
					{ type: "rerollHits", value: "ones" },
				],
				excluded: ["KHORNE", "NURGLE"],
			},
			{
				...choice,
				effects: [
					{ type: "keyword", value: "SUSTAINED HITS 1" },
					{ type: "criticalHits", value: 5, when: { attack: "ranged" } },
				],
				excluded: ["KHORNE", "CHAOS UNDIVIDED"],
			},
			// Units with other marks only have the ability itself.
			{
				...choice,
				effects: [{ type: "keyword", value: "LETHAL HITS" }],
				keywords: ["HERETIC ASTARTES NURGLE"],
			},
			{
				...choice,
				effects: [{ type: "keyword", value: "SUSTAINED HITS 1" }],
				keywords: [
					"HERETIC ASTARTES KHORNE",
					"HERETIC ASTARTES CHAOS UNDIVIDED",
				],
			},
		]);
	});

	test("aren't alternatives if the others don't change a fight", () => {
		const [ability, ...others] = read(
			"In your Command phase, select one of the following abilities. Until the start of your next Command phase, each Heretic Astartes Infantry unit from your army has that ability. Huron's Elite Each time a model in this unit makes an attack, add 1 to the Hit roll.",
		);
		expect(ability).toMatchObject({
			optional: true,
			keywords: ["HERETIC ASTARTES INFANTRY"],
		});
		expect(ability).not.toHaveProperty("alternative");
		expect(others).toEqual([]);
	});

	test("can be for some of the models of the units that they name", () => {
		expect(
			read(
				"When a friendly WORLD EATERS CHARACTER unit (excluding EPIC HERO units) is selected to fight, that unit's CHARACTER models' melee attacks have [CLEAVE 1].",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "keyword", value: "CLEAVE 1", when: { attack: "melee" } },
				],
				keywords: ["WORLD EATERS CHARACTER"],
				excluded: ["EPIC HERO"],
				models: true,
			},
		]);
		expect(
			read(
				"Each time an ADEPTA SORORITAS unit from your army is selected to fight, add 1 to the Attacks characteristic of melee weapons equipped by PENITENT models in that unit.",
			),
		).toMatchObject([
			{ keywords: ["ADEPTA SORORITAS PENITENT"], models: true },
		]);
		// All of the models that aren't characters are still named by what they aren't.
		expect(
			read(
				"Select one unit from your opponent's army. Kabal and Blades for Hire units from your army have this ability: this is completed if all non- CHARACTER models in that unit are destroyed. Each time a KABAL or BLADES FOR HIRE model in this unit makes an attack, that attack has the [PRECISION] ability.",
			),
		).toMatchObject([{ keywords: ["KABAL", "BLADES FOR HIRE"], models: true }]);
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
	});

	test("are an option for attacks against enemy units that something has happened to", () => {
		expect(
			read(
				'Necrons Monster units from your army have the following ability: Distortion Fields (Aura): While an enemy unit is within 6" of this unit, it is unravelling. While an enemy unit is unravelling, each time an attack targets that unit, improve the Armour Penetration characteristic of that attack by 1.',
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "ap", value: 1 }],
				optional: true,
			},
		]);
	});

	test("are an option for units that something has happened to", () => {
		expect(
			read(
				"Each time a Drukhari unit from your army disembarks from a Transport, until the end of the turn: Ranged weapons equipped by models in that disembarking unit have the [ignores cover] ability. Melee weapons equipped by models in that disembarking unit have the [lance] ability.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{
						type: "keyword",
						value: "IGNORES COVER",
						when: { attack: "ranged" },
					},
					{ type: "keyword", value: "LANCE", when: { attack: "melee" } },
				],
				optional: true,
				keywords: ["DRUKHARI"],
			},
		]);
		expect(
			read(
				"At the start of the battle, your WARLORD 's unit is your army's Favoured Champions. Each time a model in your army's Favoured Champions unit makes an attack, you can re-roll the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "rerollWounds", value: "failed" }],
				optional: true,
				keywords: ["EMPEROR'S CHILDREN CHARACTER"],
			},
		]);
	});

	test("can be one of several for the whole army, as far as a fight knows them", () => {
		expect(
			read(
				"At the start of the first battle round, select one of the following Hyper-adaptations to be active for TYRANIDS units from your army until the end of the battle: Swarming Instincts Each time a TYRANIDS model with this Hyper-adaptation makes an attack that targets an INFANTRY or SWARM unit, that attack has the [SUSTAINED HITS 1] ability. Hyper-aggression Each time a TYRANIDS model with this Hyper-adaptation makes an attack that targets a MONSTER or VEHICLE unit, that attack has the [LETHAL HITS] ability. Hive Predators Each time a TYRANIDS model with this Hyper-adaptation makes an attack that targets a CHARACTER unit, on a Critical Hit, that attack has the [PRECISION] ability.",
			).map(({ effects, alternative }) => ({ effects, alternative })),
		).toEqual([
			{
				effects: [
					{
						type: "keyword",
						value: "SUSTAINED HITS 1",
						when: { target: "INFANTRY/SWARM" },
					},
				],
				alternative: true,
			},
			{
				effects: [
					{
						type: "keyword",
						value: "LETHAL HITS",
						when: { target: "MONSTER/VEHICLE" },
					},
				],
				alternative: true,
			},
		]);
	});

	test("give keywords to units", () => {
		expect(
			readKeywordGrants(
				"Friendly KELERMORPH/LOCUS/SANCTUS models have KILLER. Heretic Astartes Vehicle units from your army gain the Daemon keyword.",
			),
		).toEqual([
			{
				keyword: "KILLER",
				keywords: ["KELERMORPH", "LOCUS", "SANCTUS"],
				models: true,
			},
			{ keyword: "DAEMON", keywords: ["HERETIC ASTARTES VEHICLE"] },
		]);
	});

	test("give several keywords in a list, but not abilities", () => {
		expect(
			readKeywordGrants(
				"If a friendly MILITARUM TEMPESTUS OFFICER model is your WARLORD, friendly TEMPESTUS SCIONS units have: BATTLELINE. ENDLESS MULTITUDE. +1 OC. Friendly HARLEQUINS units have Stealth.",
			),
		).toEqual([
			{ keyword: "BATTLELINE", keywords: ["TEMPESTUS SCIONS"] },
			{ keyword: "ENDLESS MULTITUDE", keywords: ["TEMPESTUS SCIONS"] },
		]);
	});

	test("can give two keywords at once", () => {
		const keywords = ["BE'LAKOR", "HERETIC ASTARTES"];

		expect(
			readKeywordGrants(
				"KEYWORDS Be'lakor and Heretic Astartes units from your army gain the SHADOW LEGION and UNDIVIDED keywords.",
			),
		).toEqual([
			{ keyword: "SHADOW LEGION", keywords },
			{ keyword: "UNDIVIDED", keywords },
		]);
	});

	test("give keywords to units that the player selects", () => {
		expect(
			readKeywordGrants(
				"In the Muster Armies step, you can select one or more ASTRA MILITARUM TITANIC units from your army to gain the CHARACTER keyword.",
			),
		).toEqual([
			{
				keyword: "CHARACTER",
				keywords: ["ASTRA MILITARUM TITANIC"],
				selected: true,
			},
		]);
		expect(
			readKeywordGrants(
				"When you select a HERETIC ASTARTES unit to include in your army, if that unit is not an EPIC HERO and does not already have one of the following keywords, you must select one for that unit and note it on your Army Roster: KHORNE. CHAOS UNDIVIDED. Each time a unit with one of these keywords gains a weapon ability, it gains another. You cannot select the KHORNE keyword for a Psyker unit.",
			),
		).toEqual([
			{
				keyword: "KHORNE",
				keywords: ["HERETIC ASTARTES"],
				excluded: ["EPIC HERO", "KHORNE", "CHAOS UNDIVIDED", "PSYKER"],
				selected: true,
			},
			{
				keyword: "CHAOS UNDIVIDED",
				keywords: ["HERETIC ASTARTES"],
				excluded: ["EPIC HERO", "CHAOS UNDIVIDED", "KHORNE"],
				selected: true,
			},
		]);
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
			{
				id: "1",
				cost: 20,
				keywords: ["NECRONS"],
				excluded: ["TITANIC"],
				models: true,
			},
			{
				id: "2",
				upgrade: true,
				keywords: ["BIG MEK WITH SHOKK ATTACK GUN"],
				models: true,
			},
		]);
		expect(
			readEnhancements({
				name: "Saturation Rounds (one per army)",
				upgrade: "true",
				description:
					"Friendly SAGITAUR/HEKATON unit only. This unit’s ranged attacks have [IGNORES COVER].",
			}),
		).toEqual([
			{
				id: "1",
				name: "Saturation Rounds",
				cost: 20,
				upgrade: true,
				keywords: ["SAGITAUR", "HEKATON"],
				abilities: [
					{
						name: "Saturation Rounds",
						side: "attack",
						effects: [
							{
								type: "keyword",
								value: "IGNORES COVER",
								when: { attack: "ranged" },
							},
						],
					},
				],
			},
		]);
	});

	test("can inflict mortal wounds", () => {
		expect(
			readEnhancements({
				name: "Digital Weapons",
				description:
					"NECRONS model only. Each time the bearer is selected to fight, roll three D6: for each 4+, one enemy unit within Engagement Range of the bearer suffers 1 mortal wound. Mortal wounds inflicted by this Enhancement are allocated as if they had the [PRECISION] ability.",
			}),
		).toMatchObject([
			{
				models: true,
				abilities: [
					{
						name: "Digital Weapons",
						effects: [
							{
								type: "mortalWounds",
								value: 4,
								dice: 3,
								keywords: ["PRECISION"],
								when: { attack: "melee" },
							},
						],
					},
				],
			},
		]);
	});

	test("are for units too where the detachment says so", () => {
		const [detachment] = importDetachments(
			[{ id: "coterie", faction_id: "NEC", name: "Corsair Coterie" }],
			ARMIES,
			[
				{
					detachment_id: "coterie",
					description:
						"Each time you add an ANHRATHE unit to your army, it can be given up to one Corsair Enhancement.",
				},
			],
			[
				{
					id: "voidstone",
					detachment_id: "coterie",
					name: "Voidstone",
					cost: "15",
					upgrade: "false",
					description:
						"Anhrathe Infantry unit only. Models in this unit have a 5+ invulnerable save.",
				},
			],
		);
		expect(detachment?.enhancements).toMatchObject([
			{ upgrade: true, keywords: ["ANHRATHE INFANTRY"] },
		]);
	});

	test("do what the detachment's rule does for every doctrine if they make all of them active", () => {
		const [detachment] = importDetachments(
			[{ id: "spear", faction_id: "NEC", name: "Black Spear Task Force" }],
			ARMIES,
			[{ detachment_id: "spear", description: MISSION_TACTICS }],
			[
				{
					id: "tome",
					detachment_id: "spear",
					name: "The Tome of Ectoclades",
					cost: "15",
					upgrade: "false",
					description:
						"WATCH MASTER/CAPTAIN model only. (Once per battle, per army) In your Command phase, you can use this ability. If you do, the assault doctrine, devastator doctrine and tactical doctrine are active for this unit until the start of your next Command phase.",
				},
			],
		);
		expect(detachment?.enhancements[0]?.abilities).toEqual([
			{
				name: "The Tome of Ectoclades",
				side: "attack",
				effects: [
					{ type: "keyword", value: "SUSTAINED HITS 1" },
					{ type: "keyword", value: "LETHAL HITS" },
				],
				optional: true,
				keywords: ["KILL TEAM"],
			},
			// Only for targets within 9".
			{
				name: "The Tome of Ectoclades",
				side: "attack",
				effects: [{ type: "keyword", value: "PRECISION" }],
				optional: true,
				keywords: ["KILL TEAM"],
			},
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
				models: true,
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

	test("only change the models that they name in the unit that the bearer leads", () => {
		expect(
			readEnhancements({
				description:
					"THOUSAND SONS model only. While the bearer is leading a unit, each time a Rubricae model in that unit makes an attack, add 1 to the Hit roll.",
			}),
		).toMatchObject([
			{
				keywords: ["THOUSAND SONS"],
				abilities: [
					{
						name: "Veil of Darkness",
						side: "attack",
						effects: [{ type: "hitRoll", value: 1 }],
						keywords: ["RUBRICAE"],
						models: true,
					},
				],
			},
		]);
	});

	test("can change a roll to a 6", () => {
		const change = (...rolls: LimitedRoll[]): Effect => ({
			type: "changeToSix",
			value: 1,
			rolls,
		});
		const [charm, relic] =
			readEnhancements(
				{
					name: "Charm",
					description:
						"NECRONS model only. While the bearer is leading a unit, once per phase, you can change the result of one Hit roll, one Wound roll or one saving throw made for that unit to an unmodified 6.",
				},
				{
					name: "Relic",
					description:
						"NECRONS model only. Once per turn, just after making a Hit roll, a Wound roll or a saving throw for a model in the bearer's unit, if the moon is up, it can use this Enhancement. If it does, treat the result as an unmodified roll of 6 instead.",
				},
			) ?? [];

		expect(charm?.abilities).toEqual([
			{
				name: "Charm",
				side: "attack",
				effects: [change("hit", "wound")],
				leading: true,
			},
			{
				name: "Charm",
				side: "defence",
				effects: [change("save")],
				leading: true,
			},
		]);
		expect(relic?.abilities).toMatchObject([
			{ side: "attack", effects: [change("hit", "wound")], optional: true },
			{ side: "defence", effects: [change("save")], optional: true },
		]);
	});

	test("can let the unit use every alternative of its army's rule", () => {
		expect(
			readEnhancements({
				description:
					"ADEPTUS MECHANICUS model only (excluding Cybernetica Datasmith models). The Conqueror Imperative and Protector Imperative are both active for the bearer's unit.",
			}),
		).toEqual([
			{
				id: "1",
				name: "Veil of Darkness",
				cost: 20,
				keywords: ["ADEPTUS MECHANICUS"],
				excluded: ["CYBERNETICA DATASMITH"],
				models: true,
				unlimited: true,
				abilities: [],
			},
		]);
		expect(
			readEnhancements({
				description:
					"WORLD EATERS model only. (Once per battle, per army) In your Command phase, you can use this ability. If you do, every Blessing of Khorne is active for this unit until the start of your next turn.",
			}),
		).toMatchObject([{ unlimited: true, abilities: [] }]);
	});

	test("can be for some of the bearer's weapons", () => {
		const readEffects = (description: string) =>
			readEnhancements({ description })?.[0]?.abilities;
		expect(
			readEffects(
				"Infantry Officer model only. Add 2 to the Attacks characteristics of the bearers Pistols.",
			),
		).toEqual([
			{
				name: "Veil of Darkness",
				side: "attack",
				effects: [
					{ type: "attacks", value: 2, when: { weapon: "CLOSE-QUARTERS" } },
				],
				single: true,
			},
		]);
		expect(
			readEffects(
				"ADEPTA SORORITAS model only. While the bearer is leading a unit, add 1 to the Attacks characteristic of Torrent weapons equipped by models in that unit, and all other ranged weapons equipped by models in that unit have the [SUSTAINED HITS 1] ability.",
			),
		).toMatchObject([
			{
				effects: [
					{ type: "attacks", value: 1, when: { weapon: "TORRENT" } },
					{ value: "SUSTAINED HITS 1", when: { attack: "ranged" } },
				],
				leading: true,
			},
		]);
	});

	test("can be for the weapons that they name", () => {
		expect(
			readEnhancement(
				"Big Mek with Shokk Attack Gun model only. The bearer's Shokk attack gun has the [BLAST] ability.",
				getWeaponNames([{ name: "Shokk attack gun" }]),
			)?.abilities,
		).toEqual([
			{
				name: "Veil",
				side: "attack",
				effects: [{ type: "keyword", value: "BLAST" }],
				single: true,
				weapon: "Shokk attack gun",
			},
		]);
	});

	test("can be for a melee weapon that the player selects, as models only fight with one", () => {
		const when = { attack: "melee" };

		expect(
			readEnhancement(
				"NECRONS model only. At the start of the battle, select one melee weapon equipped by the bearer; add 1 to the Attacks characteristic of that weapon. In addition, each time the bearer is selected to fight, it can use this Enhancement. If it does, while resolving those attacks, add 1 to the Damage characteristic of that weapon and that weapon has the [devastating wounds] and [hazardous] abilities.",
				new Map(),
			)?.abilities,
		).toMatchObject([
			{ effects: [{ type: "attacks", value: 1, when }], single: true },
			{
				effects: [
					{ type: "damage", value: 1, when },
					{ type: "keyword", value: "DEVASTATING WOUNDS", when },
					{ type: "keyword", value: "HAZARDOUS", when },
				],
				single: true,
				optional: true,
			},
		]);
	});

	test("make enemy units worse at attacking the bearer's unit, rather than the bearer's unit itself", () => {
		expect(
			readEnhancements({
				description:
					"NECRONS model only. At the start of your opponent's Shooting phase, select one enemy VEHICLE unit within 12\" of and visible to the bearer. That unit must take a Leadership test: if that test is passed, until the end of the phase, each time a model in that unit makes an attack, subtract 1 from the Hit roll.",
			}),
		).toMatchObject([
			{
				abilities: [
					{
						side: "defence",
						effects: [
							{ type: "hitRoll", value: -1, when: { attack: "ranged" } },
						],
						optional: true,
					},
				],
			},
		]);
	});
});
