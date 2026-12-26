import { describe, expect, test } from "@jest/globals";
import { createSquad } from "@/battle/tests/fixtures";
import type { Detachment, Stratagem, Unit } from "../../types";
import {
	type AllyRule,
	grantAllyKeywords,
	importAllyRules,
	limitAllies,
} from "../allies";
import type { Row } from "../tables";

const ARMIES = new Map([
	["GC", "Genestealer Cults"],
	["DRU", "Drukhari"],
	["CSM", "Chaos Space Marines"],
]);

function createDetachment(
	id: string,
	army: string,
	detachment: Partial<Detachment> = {},
): Detachment {
	return { id, name: id, army, abilities: [], enhancements: [], ...detachment };
}

const auxilia = createDetachment("auxilia", "Genestealer Cults");
const ascension = createDetachment("ascension", "Genestealer Cults");
const wager = createDetachment("wager", "Drukhari");
const raiders = createDetachment("raiders", "Drukhari");
const zealots = createDetachment("zealots", "Chaos Space Marines", {
	grants: [{ keyword: "KHORNE", keywords: ["MARKED"] }],
});
const DETACHMENTS = [auxilia, ascension, wager, raiders, zealots];

const BROOD_BROTHERS = {
	detachment_id: "auxilia",
	description:
		"You can include <b>ASTRA MILITARUM</b> units in your army, even though they do not have the GENESTEALER CULTS Faction keyword. <b>GENESTEALER CULTS</b> units are not allies.",
};
const WAGER = {
	detachment_id: "wager",
	description:
		"You can include <b>Harlequins</b> units in your army (see Codex: Aeldari). If you select this Detachment, you cannot use the Corsairs and Travelling Players army rule.",
};
const TRAVELLERS = {
	name: "Corsairs and Travelling Players",
	faction_id: "DRU",
	description:
		"If your Army Faction is DRUKHARI, you can include Harlequins and Anhrathe units in your army, even though they do not have the DRUKHARI Faction keyword.",
};
const CULTS = {
	name: "Cult of the Dark Gods",
	faction_id: "CSM",
	description:
		"If your Army Faction is HERETIC ASTARTES, you can include any of the following units in your army, and when you do so their Faction keywords are replaced with HERETIC ASTARTES:<ul><li>Khorne Berzerkers (see World Eaters)</li><li>Rubric Marines (see Thousand Sons)</li></ul>The combined points value of such units you can include in your army depends on the battle size.",
};

function importRules(
	abilities: Row<"Abilities">[],
	detachmentRules: Row<"Detachment_abilities">[],
): AllyRule[] {
	return importAllyRules(abilities, detachmentRules, DETACHMENTS, ARMIES);
}

describe("rules about allies", () => {
	test("can belong to one detachment", () => {
		expect(importRules([], [BROOD_BROTHERS])).toEqual([
			{ detachments: ["auxilia"], keywords: ["ASTRA MILITARUM"] },
		]);
	});

	test("can name units in a list", () => {
		const description =
			"You cannot include any Daemon Prince units, but you can include the following HERETIC ASTARTES units: Chaos Lord, Havocs.";
		expect(
			importRules([], [{ detachment_id: "auxilia", description }]),
		).toEqual([{ detachments: ["auxilia"], keywords: ["HERETIC ASTARTES"] }]);
	});

	test("can belong to the army, whose detachments can do without them", () => {
		expect(importRules([TRAVELLERS], [WAGER])).toEqual([
			{ detachments: ["raiders"], keywords: ["HARLEQUINS", "ANHRATHE"] },
			{ detachments: ["wager"], keywords: ["HARLEQUINS"] },
		]);
	});

	test("can give allies the keyword of the army", () => {
		const rules = importRules([CULTS], []);
		const names = ["KHORNE BERZERKERS", "RUBRIC MARINES"];

		expect(rules).toEqual([
			{
				detachments: ["zealots"],
				keywords: names,
				gained: "HERETIC ASTARTES",
			},
		]);
		expect(grantAllyKeywords([zealots, raiders], rules)).toEqual([
			{
				...zealots,
				grants: [
					{ keyword: "HERETIC ASTARTES", keywords: names },
					{ keyword: "KHORNE", keywords: ["MARKED"] },
				],
			},
			raiders,
		]);
	});

	test("are left out for armies that aren't in the catalogue", () => {
		const description = "You can include AGENTS units in your army.";
		expect(
			importRules([{ name: "Agents", faction_id: "AoI", description }], []),
		).toEqual([]);
	});
});

describe("allies", () => {
	const RULES = importRules([TRAVELLERS, CULTS], [BROOD_BROTHERS, WAGER]);

	function createStratagem(id: string, detachment: string): Stratagem {
		return {
			id,
			name: id,
			turn: "either",
			attacks: ["melee"],
			detachment,
			versions: [],
		};
	}

	/** Limits a unit that is linked to stratagems, which are described by their detachment and what they target. */
	function limit(
		unit: Partial<Unit>,
		links: [detachment: string, target: string][] = [],
	) {
		const ids = links.map((_, index) => `${index}`);
		const [limited] = limitAllies(
			[createSquad({ ...unit, stratagems: ids })],
			grantAllyKeywords(DETACHMENTS, RULES),
			RULES,
			links.map(([detachment], index) =>
				createStratagem(`${index}`, detachment),
			),
			links.map(([, target], index) => ({
				id: `${index}`,
				description: `<b>WHEN:</b> Fight phase.<br><b>TARGET:</b> ${target}<br><b>EFFECT:</b> Your unit fights.`,
			})),
		);
		return limited;
	}

	const troupe = {
		name: "Troupe",
		armies: ["Aeldari"],
		allyOf: ["Drukhari"],
		keywords: ["AELDARI", "HARLEQUINS", "INFANTRY"],
	};
	const corsairs = {
		...troupe,
		name: "Corsair Voidreavers",
		keywords: ["AELDARI", "ANHRATHE", "INFANTRY", "BATTLELINE"],
	};

	test("are only in the detachments that can take them", () => {
		const cadians = {
			armies: ["Astra Militarum"],
			allyOf: ["Genestealer Cults"],
			keywords: ["ASTRA MILITARUM", "INFANTRY"],
		};
		expect(limit(cadians)?.allyIn).toEqual(["auxilia"]);
		expect(limit(troupe)?.allyIn).toEqual(["wager", "raiders"]);
		expect(limit(corsairs)?.allyIn).toEqual(["raiders"]);
	});

	test("can be in every detachment of an army that has them for no known reason", () => {
		const votann = {
			armies: ["Leagues of Votann"],
			allyOf: ["Genestealer Cults", "Drukhari"],
			keywords: ["LEAGUES OF VOTANN", "HARLEQUINS"],
		};
		expect(limit(votann)?.allyIn).toEqual([
			"auxilia",
			"ascension",
			"wager",
			"raiders",
		]);
	});

	test("can only be targeted with the stratagems that are for them", () => {
		const links: [string, string][] = [
			["raiders", "One Drukhari unit from your army."],
			["raiders", "Up to two Drukhari Battleline units from your army."],
			["wager", "One Drukhari or Harlequins unit from your army."],
			["raiders", "That unit."],
			["craftworld", "One Asuryani unit from your army."],
		];
		expect(limit(troupe, links)?.stratagems).toEqual(["2", "3", "4"]);
		// Corsairs can't be in the detachment of the third one.
		expect(limit(corsairs, links)?.stratagems).toEqual(["3", "4"]);
	});

	test("can be targeted as units with the keyword that the army gives them", () => {
		const berzerkers = {
			name: "Khorne Berzerkers",
			armies: ["World Eaters"],
			allyOf: ["Chaos Space Marines"],
			keywords: ["WORLD EATERS", "INFANTRY", "KHORNE"],
		};
		const links: [string, string][] = [
			["zealots", "One HERETIC ASTARTES INFANTRY unit from your army."],
			["zealots", "One HERETIC ASTARTES VEHICLE unit from your army."],
		];
		expect(limit(berzerkers, links)?.stratagems).toEqual(["0"]);
	});

	test("don't change the units of other armies", () => {
		const unit = createSquad({ stratagems: ["1"] });
		expect(limitAllies([unit], DETACHMENTS, RULES, [], [])).toEqual([unit]);
	});
});
