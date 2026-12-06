import { describe, expect, test } from "@jest/globals";
import type { ModelProfile } from "../../types";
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

/** Returns what the wargear options allow of each weapon, by its name. Footnotes start with stars. */
function importLimits(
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
	return new Map(
		weapons.map(({ name, limit, added }) => [name, { limit, added }]),
	);
}

describe("wargear options", () => {
	test("let a model take more weapons, but not two of some", () => {
		const weapons = importLimits(
			[
				ranged("Burst cannon"),
				ranged("Missile pod"),
				ranged("Cyclic ion blaster"),
			],
			"This model is equipped with: burst cannon.",
			[
				"This model’s burst cannon can be replaced with one of the following:<ul><li>1 cyclic ion blaster*</li><li>1 missile pod</li></ul>",
				"This model can be equipped with up to three of the following, and can take duplicates:<ul><li>1 burst cannon</li><li>1 cyclic ion blaster*</li><li>1 missile pod</li></ul>",
				"* This model cannot have duplicates of these pieces of wargear.",
			],
			[createModel("Commander", 1)],
		);
		const added = [{ option: 1, amount: { count: 3 } }];

		expect(weapons.get("Burst cannon")).toEqual({
			limit: { offered: [{ count: 3 }] },
			added,
		});
		expect(weapons.get("Missile pod")).toEqual({
			limit: { offered: [{ count: 1 }, { count: 3 }] },
			added,
		});
		expect(weapons.get("Cyclic ion blaster")).toEqual({
			limit: { offered: [{ count: 1 }, { count: 1 }], unique: true },
			added,
		});
	});

	test("are limited to the models that can take them", () => {
		const weapons = importLimits(
			["Pistol", "Rifle", "Plasma pistol", "Plasma gun", "Heavy bolter"].map(
				ranged,
			),
			"Every model is equipped with: pistol; rifle.",
			[
				"The Sergeant’s pistol can be replaced with 1 plasma pistol.",
				"For every 5 models in this unit, 1 Trooper’s rifle can be replaced with 1 plasma gun.",
				"Up to 2 Troopers can each have their rifle replaced with 1 heavy bolter.",
			],
			[createModel("Sergeant", 1), createModel("Trooper", 4, 9)],
		);
		const getOffered = (name: string) => weapons.get(name)?.limit?.offered;

		expect(getOffered("Plasma pistol")).toEqual([{ count: 1, model: 0 }]);
		expect(getOffered("Plasma gun")).toEqual([{ count: 1, per: 5 }]);
		expect(getOffered("Heavy bolter")).toEqual([{ count: 2 }]);
	});

	test("can be taken once per unit when duplicates aren't allowed", () => {
		const weapons = importLimits(
			[ranged("Lasgun"), ranged("Flamer"), ranged("Meltagun")],
			"Every model is equipped with: lasgun.",
			[
				"Up to 3 Troopers can each have their lasgun replaced with one of the following (duplicates are not allowed):<ul><li>1 flamer</li><li>1 meltagun</li></ul>",
			],
		);

		expect(weapons.get("Flamer")?.limit).toEqual({ offered: [{ count: 1 }] });
	});

	test("follow footnotes about the whole unit", () => {
		const weapons = importLimits(
			[ranged("Lasgun"), ranged("Flamer")],
			"Every model is equipped with: lasgun.",
			[
				"Any number of Troopers can each have their lasgun replaced with 1 flamer*.",
				"* You cannot select the same weapon more than once per unit unless it contains 10 models, in which case you cannot select the same weapon more than twice per unit.",
			],
		);

		expect(weapons.get("Flamer")?.limit).toEqual({
			offered: [{ count: 1, model: 0 }],
			max: [{ count: 1 }, { count: 1, per: 10 }],
		});
	});

	test("can give weapons with every choice, or more of the same weapon", () => {
		const weapons = importLimits(
			[
				ranged("Shuriken catapult"),
				ranged("Shuriken pistol"),
				melee("Diresword"),
			],
			"Every model is equipped with: shuriken catapult.",
			[
				"The Exarch’s shuriken catapult can be replaced with 1 shuriken pistol and one of the following:<ul><li>1 diresword</li><li>1 power glaive</li></ul>",
				"If this unit’s Exarch is equipped with 1 shuriken catapult, it can be equipped with 1 additional shuriken catapult.",
			],
			[createModel("Exarch", 1), createModel("Dire Avenger", 4, 9)],
		);

		expect(weapons.get("Shuriken pistol")?.limit).toEqual({
			offered: [{ count: 1, model: 0 }],
		});
		expect(weapons.get("Shuriken catapult")).toEqual({
			limit: { offered: [{ count: 1 }] },
			added: [{ option: 1, amount: { count: 1 } }],
		});
	});

	test("follow footnotes about how many weapons each model can have", () => {
		const weapons = importLimits(
			[ranged("Burst cannon"), ranged("Missile pod")],
			"Every model is equipped with: burst cannon.",
			[
				"Any number of models can each be equipped with up to three of the following, and can take duplicates**:<ul><li>1 burst cannon</li><li>1 missile pod</li></ul>",
				"** Each model cannot be equipped with more than 3 ranged weapons.",
			],
		);

		// Every model has a burst cannon already, so it can only take two more.
		expect(weapons.get("Missile pod")?.added).toEqual([
			{ option: 0, amount: { count: 2, per: 1 } },
		]);
	});
});
