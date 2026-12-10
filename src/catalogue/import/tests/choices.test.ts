import { describe, expect, test } from "@jest/globals";
import type { ModelProfile } from "../../types";
import { groupWeapons } from "../choices";
import type { Row } from "../tables";
import { importWeapons } from "../weapons";

const PROFILE = { A: "2", BS_WS: "3", S: "4", AP: "-1", D: "1" };
const ranged = (name: string) => ({ ...PROFILE, name, type: "Ranged" });
const melee = (name: string) => ({ ...PROFILE, name, type: "Melee" });

function createModel(name: string, count: number, maxCount = count) {
	const model: ModelProfile = {
		name,
		count,
		maxCount,
		toughness: 4,
		wounds: 2,
		save: 3,
	};
	return model;
}

/** Groups the weapons of a datasheet with these wargear options. */
function group(
	wargear: Row[],
	loadout: string,
	options: string[],
	models = [createModel("Trooper", 5, 10)],
) {
	const rows = options.map((description) => ({
		description,
		button: description.startsWith("*") ? "*" : "•",
	}));
	const weapons = importWeapons(wargear, rows, loadout, models);
	return groupWeapons({ models, weapons }, rows);
}

const one = (name: string) => ({ name, count: 1 });

describe("weapon choices", () => {
	test("go with the weapons that they replace, and those that models can take besides come after them", () => {
		const groups = group(
			[
				ranged("Heavy burst cannon"),
				ranged("Ion accelerator"),
				ranged("Twin fusion blaster"),
				ranged("Twin plasma rifle"),
				ranged("Twin smart missile system"),
				ranged("Missile drone"),
				melee("Riptide fists"),
			],
			"This model is equipped with: heavy burst cannon; twin plasma rifle; Riptide fists.",
			[
				"This model’s heavy burst cannon can be replaced with 1 ion accelerator.",
				"This model’s twin plasma rifles can be replaced with one of the following:<ul><li>1 twin fusion blaster</li><li>1 twin smart missile system</li></ul>",
				"This model can be equipped with up to 2 missile drones.",
			],
			[createModel("Riptide", 1)],
		);

		expect(groups).toEqual([
			{
				type: "ranged",
				standard: ["Heavy burst cannon"],
				choices: [{ weapons: [one("Ion accelerator")] }],
			},
			{
				type: "ranged",
				standard: ["Twin plasma rifle"],
				choices: [
					{ weapons: [one("Twin fusion blaster")] },
					{ weapons: [one("Twin smart missile system")] },
				],
			},
			{
				type: "ranged",
				standard: [],
				choices: [{ weapons: [{ name: "Missile drone", count: 2 }] }],
			},
			{ type: "melee", standard: ["Riptide fists"], choices: [] },
		]);
	});

	test("share a group for weapons that the models give up together", () => {
		const groups = group(
			[
				ranged("Heavy bolt pistol"),
				ranged("Master-crafted bolter"),
				ranged("Plasma pistol"),
				ranged("Grav-pistol"),
			],
			"This model is equipped with: heavy bolt pistol; master-crafted bolter.",
			[
				"This model’s master-crafted bolter and heavy bolt pistol can be replaced with 1 plasma pistol.",
				"This model’s master-crafted bolter can be replaced with 1 grav-pistol.",
			],
			[createModel("Captain", 1)],
		);

		// The grav-pistol only replaces one of them.
		expect(groups).toEqual([
			{
				type: "ranged",
				standard: ["Heavy bolt pistol", "Master-crafted bolter"],
				choices: [
					{ weapons: [one("Plasma pistol")] },
					{
						weapons: [one("Grav-pistol")],
						instead: ["Master-crafted bolter"],
					},
				],
			},
		]);
	});

	test("say who can take them, and what else the models give up for them", () => {
		const groups = group(
			[
				ranged("Kombi-skorcha"),
				ranged("Kombi-rokkit"),
				ranged("Shoota"),
				ranged("Big shoota"),
				melee("Kustom choppa"),
				melee("Big choppa"),
				melee("Choppa"),
			],
			"<b>The Nob is equipped with:</b> kombi-skorcha; kustom choppa.<br><b>Every Boy is equipped with:</b> shoota; choppa.",
			[
				"Any number of Nob models can each have their kustom choppa and kombi-skorcha replaced with 1 big choppa.",
				"Any number of Nob models can each have their kombi-skorcha replaced with 1 kombi-rokkit.",
				"For every 10 models in this unit, 1 Boy model can have their shoota replaced with 1 big shoota.",
			],
			[createModel("Nob", 1), createModel("Boy", 9, 19)],
		);
		const nob = { count: 1, model: 0 };

		expect(groups).toEqual([
			{
				type: "ranged",
				standard: ["Kombi-skorcha"],
				choices: [{ weapons: [one("Kombi-rokkit")], takers: nob }],
			},
			{
				type: "ranged",
				standard: ["Shoota"],
				choices: [
					{
						weapons: [one("Big shoota")],
						takers: { count: 1, per: 10, model: 1 },
					},
				],
			},
			{
				type: "melee",
				standard: ["Kustom choppa"],
				choices: [
					{
						weapons: [one("Big choppa")],
						takers: nob,
						instead: ["Kustom choppa", "Kombi-skorcha"],
					},
				],
			},
			{ type: "melee", standard: ["Choppa"], choices: [] },
		]);
	});

	test("that give weapons of both types show the other with them", () => {
		const groups = group(
			[ranged("Phosphor blaster"), melee("Twin fist"), melee("Fist")],
			"Every model is equipped with: twin fist.",
			[
				"Any number of models can each have their twin fist replaced with 1 phosphor blaster and 1 fist.",
			],
		);

		// The blaster comes besides the ranged weapons, which the models give up none of.
		expect(groups).toEqual([
			{
				type: "ranged",
				standard: [],
				choices: [
					{
						weapons: [one("Phosphor blaster")],
						instead: ["Twin fist"],
						with: ["Fist"],
					},
				],
			},
			{
				type: "melee",
				standard: ["Twin fist"],
				choices: [{ weapons: [one("Fist")], with: ["Phosphor blaster"] }],
			},
		]);
	});

	test("that give back what the models give up add the other weapons", () => {
		const groups = group(
			[ranged("Storm bolter"), ranged("Cyclone missile launcher")],
			"Every model is equipped with: storm bolter.",
			[
				"For every 5 models in this unit, 1 Trooper’s storm bolter can be replaced with 1 cyclone missile launcher and 1 storm bolter.",
			],
		);

		expect(groups).toEqual([
			{ type: "ranged", standard: ["Storm bolter"], choices: [] },
			{
				type: "ranged",
				standard: [],
				choices: [
					{
						weapons: [one("Cyclone missile launcher")],
						takers: { count: 1, per: 5, model: 0 },
					},
				],
			},
		]);
	});

	test("that replace what another choice gave join it", () => {
		const groups = group(
			[
				ranged("Shuriken pistol"),
				ranged("Shuriken rifle"),
				ranged("Shuriken cannon"),
				melee("Power sword"),
			],
			"Every model is equipped with: shuriken pistol; power sword.",
			[
				"Any number of models can each have their shuriken pistol and power sword replaced with 1 shuriken rifle.",
				"If this unit contains 10 models, 1 model’s shuriken rifle can be replaced with 1 shuriken cannon.",
			],
		);

		expect(groups).toEqual([
			{
				type: "ranged",
				standard: ["Shuriken pistol"],
				choices: [
					{
						weapons: [one("Shuriken rifle")],
						instead: ["Shuriken pistol", "Power sword"],
					},
					{
						weapons: [one("Shuriken cannon")],
						takers: { count: 1, size: { min: 10 } },
						instead: ["Shuriken rifle"],
					},
				],
			},
			{ type: "melee", standard: ["Power sword"], choices: [] },
		]);
	});

	test("keep once what several choices give, with only what they all give with it", () => {
		const groups = group(
			[
				ranged("Flamer"),
				ranged("Meltagun"),
				melee("Chainsword"),
				melee("Close combat weapon"),
				melee("Power fist"),
			],
			"Every model is equipped with: chainsword.",
			[
				"1 Trooper’s chainsword can be replaced with one of the following:<ul><li>1 flamer and 1 close combat weapon</li><li>1 meltagun and 1 close combat weapon</li><li>1 power fist</li></ul>",
			],
		);
		const trooper = { count: 1 };

		expect(groups).toEqual([
			{
				type: "ranged",
				standard: [],
				choices: [
					{
						weapons: [one("Flamer")],
						takers: trooper,
						instead: ["Chainsword"],
						with: ["Close combat weapon"],
					},
					{
						weapons: [one("Meltagun")],
						takers: trooper,
						instead: ["Chainsword"],
						with: ["Close combat weapon"],
					},
				],
			},
			{
				type: "melee",
				standard: ["Chainsword"],
				choices: [
					{ weapons: [one("Close combat weapon")], takers: trooper },
					{ weapons: [one("Power fist")], takers: trooper },
				],
			},
		]);
	});

	test("let models take some of a list, and leave alone weapons that nothing offers", () => {
		const groups = group(
			[
				ranged("Rail rifle"),
				ranged("Seeker missile"),
				ranged("Twin plasma rifle"),
				ranged("Mystery cannon"),
			],
			"Every model is equipped with: rail rifle.",
			[
				"Any number of models can each be equipped with up to two of the following:<ul><li>1 seeker missile</li><li>1 twin plasma rifle</li></ul>",
			],
		);

		expect(groups).toEqual([
			{ type: "ranged", standard: ["Rail rifle"], choices: [] },
			{ type: "ranged", standard: ["Mystery cannon"], choices: [] },
			{
				type: "ranged",
				standard: [],
				choices: [
					{ weapons: [one("Seeker missile")] },
					{ weapons: [one("Twin plasma rifle")] },
				],
				picks: 2,
			},
		]);
	});
});
