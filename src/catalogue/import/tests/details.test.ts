import { describe, expect, test } from "@jest/globals";
import { importDetails } from "../details";
import { TABLES, type Tables } from "../tables";
import { toRulesText } from "../text";

/** A core rule as the export writes it, with its name, number and flavour text, and the number of a rule it mentions. */
const DEEP_STRIKE =
	'<div class="abWrap BreakInsideAvoid"><div class="abNameWrap"><div class="abName">DEEP STRIKE<span class="h_number">24.09</span></div><div class="abIcon"></div></div><p class="ShowFluff abLegend">There are many ways to deploy troops.</p>Each time this unit makes an <b>ingress move</b> (<span class="tooltip00008"><span class="tt kwbu">20.04</span></span>), it can be set up more than 8" from all enemy units.</div>';

function createTables(tables: Partial<Tables>): Tables {
	const empty = Object.fromEntries(TABLES.map((name) => [name, []]));
	return { ...empty, ...tables } as Tables;
}

describe("details of units", () => {
	const tables = createTables({
		Last_update: [{ last_update: "2026-12-01 10:00:00" }],
		Abilities: [
			{ id: "ds", name: "Deep Strike", description: DEEP_STRIKE },
			{
				id: "fnp",
				name: "Feel No Pain",
				description: "Roll one D6: on an <b>X+</b>, that wound is not lost.",
			},
		],
		Datasheets: [
			{
				id: "1",
				name: "Warboss",
				damaged_w: "1-4",
				damaged_description: "Subtract 1 from the Hit roll.",
			},
			{ id: "2", name: "Deff Dread" },
			{ id: "3", name: "Mek" },
		],
		Datasheets_abilities: [
			{ datasheet_id: "1", ability_id: "ds", type: "Core" },
			{ datasheet_id: "1", ability_id: "fnp", type: "Core", parameter: "5+" },
			{
				datasheet_id: "1",
				name: "MIGHT IS RIGHT",
				type: "Datasheet",
				description:
					"This model’s melee attacks have:<br><ul><li>+3 <b>A</b>.</li><li>+2 <b>S</b>.</li></ul>",
			},
			{
				datasheet_id: "1",
				name: "Kustom Force Field",
				type: "Wargear",
				description: "This unit has 4+ InSv against ranged attacks.",
			},
			{ datasheet_id: "2", ability_id: "ds", type: "Core" },
		],
		Datasheets_keywords: [
			{ datasheet_id: "1", keyword: "Infantry", is_faction_keyword: "false" },
			{ datasheet_id: "1", keyword: "Orks", is_faction_keyword: "true" },
		],
	});
	const details = importDetails(
		tables,
		["1", "2"].map((id) => ({ id, models: [], weapons: [] })),
	);

	test("have the abilities in the order of the datasheet, and the rule for when it's damaged last", () => {
		expect(details.units["1"]?.abilities).toEqual([
			{ name: "Deep Strike", kind: "core", rules: "ds" },
			{ name: "Feel No Pain 5+", kind: "core", rules: "fnp" },
			{
				name: "Might Is Right",
				kind: "datasheet",
				text: "This model's melee attacks have:\n• +3 A.\n• +2 S.",
			},
			{
				name: "Kustom Force Field",
				kind: "wargear",
				text: "This unit has 4+ InSv against ranged attacks.",
			},
			{
				name: "Damaged: 1-4 wounds remaining",
				kind: "datasheet",
				text: "Subtract 1 from the Hit roll.",
			},
		]);
	});

	test("keep the rules that datasheets share once", () => {
		expect(details.units["2"]?.abilities).toEqual([
			{ name: "Deep Strike", kind: "core", rules: "ds" },
		]);
		expect(details.rules).toEqual({
			ds: 'Each time this unit makes an ingress move, it can be set up more than 8" from all enemy units.',
			fnp: "Roll one D6: on an X+, that wound is not lost.",
		});
	});

	test("have the faction keywords", () => {
		expect(details.units["1"]?.factionKeywords).toEqual(["ORKS"]);
		expect(details.units["2"]?.factionKeywords).toEqual([]);
	});

	test("are only for the datasheets of the catalogue", () => {
		expect(Object.keys(details.units)).toEqual(["1", "2"]);
		expect(details.updated).toBe("2026-12-01");
	});
});

describe("rules", () => {
	test("leave out the name, number and flavour text of core rules, and the numbers of the rules they mention", () => {
		expect(toRulesText(DEEP_STRIKE)).toBe(
			'Each time this unit makes an ingress move, it can be set up more than 8" from all enemy units.',
		);
		expect(
			toRulesText(
				'Your unit moves as described in <a href="#Moving">Moving</a> (<span class="tooltip00009"><span class="tt kwbu">03</span></span>).',
			),
		).toBe("Your unit moves as described in Moving.");
	});

	test("keep the apostrophes and brackets next to keywords", () => {
		expect(
			toRulesText(
				'On a 1, this <span class="kwb">PSYKER</span>’s unit (excluding <span class="kwb">VEHICLES</span>) suffers D3 mortal wounds.',
			),
		).toBe(
			"On a 1, this PSYKER's unit (excluding VEHICLES) suffers D3 mortal wounds.",
		);
	});

	test("put each row of a table on a line, without the empty ones", () => {
		const html =
			'<table><tbody><tr><td colspan="2"><b>Aberrants</b></td></tr><tr><td>5 models</td><td>4 Resurgence points</td></tr><tr><td></td><td></td></tr></tbody></table>';
		expect(toRulesText(html)).toBe(
			"Aberrants\n| 5 models | 4 Resurgence points",
		);
	});

	test("make headings of the names of orders, without the characteristics that they repeat", () => {
		const html =
			'<table><tbody><tr><td class="td_w"><p style="display:block" class="impact18">Take Aim!</p><p><div class="dsCharWrap" style="float:left;"><div class="dsCharFrame dsColorBgAM"><div class="dsCharName">BS</div><div class="dsCharFrameBack"><div class="dsCharValue dsColorAM">+1</div></div></div></div>Improve the Ballistic Skill characteristic by 1.</p></td></tr></tbody></table>';
		expect(toRulesText(html)).toBe(
			"TAKE AIM!\nImprove the Ballistic Skill characteristic by 1.",
		);
	});

	test("write out what is drawn", () => {
		const blessing =
			'<p class="impact18">WARP BLADES</p><p><div class="cruWEwrapAll"><div class="cruWEwrap"><div class="cruD5w"></div><div class="cruD5w"></div><div class="cruPlusw"></div><div class="cruORw"></div><div class="cruD2w"></div><div class="cruD2w"></div><div class="cruD2w"></div><div class="cruPlusw"></div></div><div class="cruWEright"></div></div>Melee weapons have [LETHAL HITS].</p>';
		expect(toRulesText(blessing)).toBe(
			"WARP BLADES\nDouble 5+ or Triple 2+\nMelee weapons have [LETHAL HITS].",
		);

		const deeds =
			'<table><tbody><tr><td><div class="cruGermaniaHeader">&nbsp;Deed</div></td><td><b>D6</b></td></tr><tr><td>Slay the tyrant.</td><td><b><img src="/wh40k10ed/img/d1.png">&nbsp;&nbsp;<img src="/wh40k10ed/img/d2.png"></b></td></tr></tbody></table>';
		expect(toRulesText(deeds)).toBe("| Deed | D6\n| Slay the tyrant. | 1-2");

		const dread =
			'<div class="stratName_CS stratReq"><span>DOOM</span><span><div class="cruD6wrap"><div class="cruD2"></div></div></span></div>';
		expect(toRulesText(dread)).toBe("2. DOOM");

		const ritual =
			'<div class="cruWarpChargeWrap"><div class="cruWarpChargeName">WARP CHARGE</div><div class="cruWarpChargeTS"><div class="cruWarpChargeTSNumber">7</div></div></div>Select one enemy unit.';
		expect(toRulesText(ritual)).toBe("Warp Charge 7\nSelect one enemy unit.");
	});
});
