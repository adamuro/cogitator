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
	wargear: Row<"Datasheets_wargear">[],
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
		// Each list of choices has its own room, which all of its weapons share.
		const first = { option: 0, amount: { count: 1 }, room: { count: 1 } };
		const second = { option: 1, amount: { count: 3 }, room: { count: 3 } };

		expect(weapons.get("Burst cannon")).toEqual({
			limit: { offered: [{ count: 3 }], shared: [second] },
			added,
		});
		expect(weapons.get("Missile pod")).toEqual({
			limit: { offered: [{ count: 1 }, { count: 3 }], shared: [first, second] },
			added,
		});
		// The model can't have two of it, so the second list adds nothing.
		expect(weapons.get("Cyclic ion blaster")).toEqual({
			limit: {
				offered: [{ count: 1 }],
				unique: true,
				shared: [first, { ...second, amount: { count: 1 } }],
			},
			added,
		});
	});

	test("are limited to the models that can take them", () => {
		const weapons = importLimits(
			[
				"Pistol",
				"Rifle",
				"Plasma pistol",
				"Plasma gun",
				"Heavy bolter",
				"Hand flamer",
			].map(ranged),
			"Every model is equipped with: pistol; rifle.",
			[
				"The Sergeant’s pistol can be replaced with 1 plasma pistol.",
				"For every 5 models in this unit, 1 Trooper’s rifle can be replaced with 1 plasma gun.",
				"Up to 2 Troopers can each have their rifle replaced with 1 heavy bolter.",
				"All of the models in this unit can each have their pistol replaced with 1 hand flamer.",
			],
			[createModel("Sergeant", 1), createModel("Trooper", 4, 9)],
		);
		const getOffered = (name: string) => weapons.get(name)?.limit?.offered;

		expect(getOffered("Plasma pistol")).toEqual([{ count: 1, model: 0 }]);
		expect(getOffered("Plasma gun")).toEqual([{ count: 1, per: 5, model: 1 }]);
		expect(getOffered("Heavy bolter")).toEqual([{ count: 2 }]);
		expect(getOffered("Hand flamer")).toEqual([{ count: 1, per: 1 }]);
	});

	test("count once if a model can only make one of the swaps that offer them", () => {
		const weapons = importLimits(
			[
				...["Frag launcher", "Krak launcher", "Vengor launcher"].map(ranged),
				ranged("Rifle"),
				...["Fists", "Chainsword", "Power weapon"].map(melee),
			],
			"Every model is equipped with: frag launcher; rifle; fists.",
			[
				"The Sergeant’s frag launcher can be replaced with 1 vengor launcher.",
				"The Sergeant’s krak launcher can be replaced with 1 vengor launcher.",
				"All models in this unit can each have their frag launcher replaced with 1 krak launcher.",
				"The Sergeant’s fists can be replaced with one of the following:<ul><li>1 chainsword</li><li>1 power weapon*</li></ul>",
				"The Sergeant’s rifle can be replaced with one of the following:<ul><li>1 chainsword</li><li>1 power weapon*</li></ul>",
				"* Maximum 1 per model.",
			],
			[createModel("Sergeant", 1), createModel("Trooper", 4, 9)],
		);
		const getOffered = (name: string) => weapons.get(name)?.limit?.offered;

		// The krak launcher takes the place of the frag launcher, so the sergeant can only have one vengor launcher.
		expect(getOffered("Vengor launcher")).toEqual([{ count: 1, model: 0 }]);
		// The fists and the rifle are held in different places, so the sergeant can have two chainswords.
		expect(getOffered("Chainsword")).toEqual([
			{ count: 1, model: 0 },
			{ count: 1, model: 0 },
		]);
		// But not two of what a model can only have one of.
		expect(getOffered("Power weapon")).toEqual([{ count: 1, model: 0 }]);

		const vehicle = importLimits(
			["Heavy bolter", "Multi-laser", "Heavy flamer"].map(ranged),
			"This model is equipped with: heavy bolter; multi-laser.",
			[
				"This model’s heavy bolter can be replaced with 1 heavy flamer.",
				"This model’s multi-laser can be replaced with one of the following:<ul><li>1 heavy bolter</li><li>1 heavy flamer</li></ul>",
			],
			[createModel("Tank", 1)],
		);
		// The tank has a heavy bolter of its own, so the one that replaces the multi-laser is in another place.
		expect(vehicle.get("Heavy flamer")?.limit?.offered).toEqual([
			{ count: 1 },
			{ count: 1 },
		]);
	});

	test("can be taken once per unit when duplicates aren't allowed", () => {
		const weapons = importLimits(
			[ranged("Lasgun"), ranged("Flamer"), ranged("Meltagun")],
			"Every model is equipped with: lasgun.",
			[
				"Up to 3 Troopers can each have their lasgun replaced with one of the following (duplicates are not allowed):<ul><li>1 flamer</li><li>1 meltagun</li></ul>",
			],
		);

		expect(weapons.get("Flamer")?.limit).toEqual({
			offered: [{ count: 1 }],
			// Each of the 3 can choose one of them.
			shared: [{ option: 0, amount: { count: 1 }, room: { count: 3 } }],
		});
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

	test("can be only for units of some sizes", () => {
		const weapons = importLimits(
			[
				"Rifle",
				"Flamer",
				"Plasma gun",
				"Meltagun",
				"Heavy bolter",
				"Grenade launcher",
			].map(ranged),
			"Every model is equipped with: rifle.",
			[
				"If this unit contains 10 models, one model's rifle can be replaced with 1 flamer.",
				"If this unit contains only 5 models, 1 Trooper's rifle can be replaced with 1 plasma gun.",
				"If this unit contains 9 or fewer models:<ul><li>Up to 2 models can each have their rifle replaced with 1 meltagun</li></ul>",
				"If this unit contains 10 or more models:<ul><li>Up to 4 models can each have their rifle replaced with 1 meltagun</li><li>1 Trooper can replace its rifle with 1 heavy bolter</li></ul>",
				"For every 5 models in this unit:<ul><li>1 model's rifle can be replaced with 1 grenade launcher</li></ul>",
			],
		);

		expect(weapons.get("Flamer")?.limit).toEqual({
			offered: [{ count: 1, size: { min: 10 } }],
		});
		expect(weapons.get("Plasma gun")?.limit).toEqual({
			offered: [{ count: 1, size: { min: 5, max: 5 } }],
		});
		// The options of a list share its condition.
		expect(weapons.get("Meltagun")?.limit).toEqual({
			offered: [
				{ count: 2, size: { max: 9 } },
				{ count: 4, size: { min: 10 } },
			],
		});
		expect(weapons.get("Heavy bolter")?.limit).toEqual({
			offered: [{ count: 1, size: { min: 10 } }],
		});
		expect(weapons.get("Grenade launcher")?.limit).toEqual({
			offered: [{ count: 1, per: 5 }],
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

describe("lists of weapons to choose between", () => {
	test("share their room, even if several lists offer a weapon", () => {
		const weapons = importLimits(
			[
				"Pistol",
				"Rifle",
				"Plasma pistol",
				"Hand flamer",
				"Flamer",
				"Meltagun",
				"Heavy bolter",
				"Plasma gun",
			].map(ranged),
			"Every model is equipped with: pistol; rifle.",
			[
				"The Sergeant’s pistol can be replaced with one of the following:<ul><li>1 plasma pistol</li><li>1 hand flamer</li></ul>",
				"1 Trooper’s rifle can be replaced with one of the following:<ul><li>1 flamer</li><li>1 meltagun</li></ul>",
				"1 Trooper’s rifle can be replaced with one of the following:<ul><li>1 flamer</li><li>1 meltagun</li><li>1 heavy bolter</li></ul>",
				"For every 5 models in this unit, 1 Trooper’s rifle can be replaced with 1 plasma gun.",
			],
			[createModel("Sergeant", 1), createModel("Trooper", 4, 9)],
		);
		const getShared = (name: string) => weapons.get(name)?.limit?.shared;
		const sergeant = { count: 1, model: 0 };
		const one = { count: 1 };

		expect(getShared("Plasma pistol")).toEqual([
			{ option: 0, amount: sergeant, room: sergeant },
		]);
		expect(getShared("Meltagun")).toEqual([
			{ option: 1, amount: one, room: one },
			{ option: 2, amount: one, room: one },
		]);
		expect(getShared("Heavy bolter")).toEqual([
			{ option: 2, amount: one, room: one },
		]);
		// A weapon that nothing else is offered with has nothing to share.
		expect(getShared("Plasma gun")).toBeUndefined();
		expect(getShared("Rifle")).toBeUndefined();
	});

	test("leave out weapons that every choice gives, and count one of a set", () => {
		const weapons = importLimits(
			[
				ranged("Shuriken catapult"),
				ranged("Shuriken pistol"),
				ranged("Storm bolter"),
				melee("Diresword"),
				melee("Power glaive"),
				melee("Chainfist"),
				melee("Thunder hammer"),
			],
			"Every model is equipped with: shuriken catapult; storm bolter.",
			[
				"The Exarch’s shuriken catapult can be replaced with 1 shuriken pistol and one of the following:<ul><li>1 diresword</li><li>1 power glaive</li></ul>",
				"The Exarch’s storm bolter can be replaced with one of the following:<ul><li>1 storm bolter and 1 chainfist</li><li>1 thunder hammer</li></ul>",
			],
			[createModel("Exarch", 1), createModel("Dire Avenger", 4, 9)],
		);
		const getOptions = (name: string) =>
			weapons.get(name)?.limit?.shared?.map(({ option }) => option);

		expect(getOptions("Shuriken pistol")).toBeUndefined();
		expect(getOptions("Diresword")).toEqual([0]);
		expect(getOptions("Power glaive")).toEqual([0]);
		// The models have storm bolters already, so the chainfist tells the choice apart.
		expect(getOptions("Storm bolter")).toBeUndefined();
		expect(getOptions("Chainfist")).toEqual([1]);
		expect(getOptions("Thunder hammer")).toEqual([1]);
	});

	test("allow as many choices as they say, of as many weapons as a choice gives", () => {
		const weapons = importLimits(
			[
				"Kannon",
				"Big shoota",
				"Rokkit launcha",
				"Skorcha",
				"Heavy bolter",
				"Heavy flamer",
			].map(ranged),
			"This model is equipped with: kannon.",
			[
				"This model can be equipped with up to two of the following:<ul><li>1 big shoota</li><li>1 rokkit launcha</li></ul>",
				"This model’s kannon can be replaced with 1 deff rolla and three of the following:<ul><li>1 big shoota</li><li>1 skorcha</li></ul>",
				"This model can be equipped with one of the following:<ul><li>2 heavy bolters</li><li>2 heavy flamers</li></ul>",
			],
			[createModel("Tank", 1)],
		);
		const getRooms = (name: string) =>
			weapons.get(name)?.limit?.shared?.map(({ room }) => room);

		expect(getRooms("Rokkit launcha")).toEqual([{ count: 2 }]);
		expect(getRooms("Big shoota")).toEqual([{ count: 2 }, { count: 3 }]);
		expect(getRooms("Heavy flamer")).toEqual([{ count: 2 }]);
	});

	test("aren't shared if they don't say how many to choose", () => {
		const weapons = importLimits(
			["Rifle", "Plasma gun", "Meltagun"].map(ranged),
			"Every model is equipped with: rifle.",
			["1 Trooper’s rifle can be replaced with 1 plasma gun or 1 meltagun."],
		);

		expect(weapons.get("Plasma gun")?.limit?.shared).toBeUndefined();
		expect(weapons.get("Meltagun")?.limit?.shared).toBeUndefined();
	});
});

/** Returns what each weapon replaces, which option adds it, and what comes with it, by its name. */
function importSwaps(
	wargear: Row<"Datasheets_wargear">[],
	loadout: string,
	options: string[],
) {
	const rows = options.map((description) => ({ description, button: "•" }));
	const weapons = importWeapons(wargear, rows, loadout, [
		createModel("Trooper", 5, 10),
	]);
	return new Map(
		weapons.map(({ name, replaces, added, comesWith, comesInPlace }) => [
			name,
			{
				replaces,
				options: added?.map(({ option }) => option),
				comesWith,
				comesInPlace,
			},
		]),
	);
}

describe("the choices of wargear options", () => {
	test("swap one weapon for another, even if another choice adds one", () => {
		const weapons = importSwaps(
			[
				ranged("Storm bolter"),
				ranged("Assault cannon"),
				ranged("Cyclone missile launcher"),
				melee("Power fist"),
			],
			"Every model is equipped with: power fist; storm bolter.",
			[
				"Up to 3 Troopers can each have their storm bolter replaced with one of the following:<ul><li>1 assault cannon</li><li>1 cyclone missile launcher and 1 storm bolter</li></ul>",
			],
		);

		// Only the missile launcher uses the room of the option, which keeps the storm bolter.
		expect(weapons.get("Assault cannon")).toEqual({
			replaces: ["Storm bolter"],
		});
		expect(weapons.get("Cyclone missile launcher")).toEqual({
			replaces: [],
			options: [0],
		});
		expect(weapons.get("Storm bolter")).toEqual({ replaces: [] });
	});

	test("swap a weapon for a set of weapons, which come together", () => {
		const weapons = importSwaps(
			[
				ranged("Flamestorm gauntlets"),
				ranged("Boltstorm gauntlets"),
				ranged("Fragstorm grenade launcher"),
				melee("Power fists"),
			],
			"Every model is equipped with: 1 flamestorm gauntlets; 1 power fists.",
			[
				"All models in this unit can each have their flamestorm gauntlets replaced with 1 boltstorm gauntlets and 1 fragstorm grenade launcher.",
			],
		);

		// The second weapon takes the room that the option adds.
		expect(weapons.get("Boltstorm gauntlets")).toEqual({
			replaces: ["Flamestorm gauntlets"],
			comesWith: ["Fragstorm grenade launcher"],
		});
		expect(weapons.get("Fragstorm grenade launcher")).toEqual({
			replaces: [],
			options: [0],
			comesWith: ["Boltstorm gauntlets"],
			comesInPlace: ["Boltstorm gauntlets"],
		});
	});

	test("tell which weapons of a set take the place of what's given up", () => {
		const weapons = importSwaps(
			[
				ranged("Death spinner"),
				ranged("Spinneret rifle"),
				ranged("Death weavers"),
				melee("Powerblades"),
			],
			"Every model is equipped with: death spinner.",
			[
				"Any number of Troopers can each have their death spinner replaced with one of the following:<ul><li>1 spinneret rifle and 1 death weavers</li><li>1 powerblades and 1 death weavers</li></ul>",
			],
		);

		// The death weavers are extra next to a spinneret rifle, but replace the death spinner next to powerblades.
		expect(weapons.get("Spinneret rifle")).toEqual({
			replaces: ["Death spinner"],
			comesWith: ["Death weavers"],
		});
		expect(weapons.get("Powerblades")).toEqual({
			replaces: [],
			options: [0],
			comesWith: ["Death weavers"],
			comesInPlace: ["Death weavers"],
		});
		expect(weapons.get("Death weavers")).toEqual({
			replaces: ["Death spinner"],
			options: [0],
		});
	});

	test("give up weapons of other types for the first weapon of a choice", () => {
		const weapons = importSwaps(
			[
				ranged("Shoota"),
				ranged("Skorcha"),
				melee("Krumpa"),
				melee("Choppa"),
				melee("Big choppa"),
			],
			"Every model is equipped with: 1 krumpa; 1 shoota.",
			[
				"For every 5 models in this unit, 1 model can have their krumpa and shoota replaced with 1 skorcha and 1 choppa.",
				"For every 5 models in this unit, 1 model can have their krumpa and shoota replaced with 1 big choppa.",
			],
		);

		expect(weapons.get("Big choppa")).toEqual({
			replaces: ["Krumpa", "Shoota"],
		});
		// Each weapon of a set replaces those of its own type.
		expect(weapons.get("Skorcha")).toEqual({
			replaces: ["Shoota"],
			comesWith: ["Choppa"],
			comesInPlace: ["Choppa"],
		});
		expect(weapons.get("Choppa")).toEqual({
			replaces: ["Krumpa"],
			comesWith: ["Skorcha"],
			comesInPlace: ["Skorcha"],
		});
	});

	test("can be for models that have something else", () => {
		const weapons = importSwaps(
			[melee("Blade"), melee("Tool"), melee("Power weapon")],
			"Every model is equipped with: blade.",
			[
				"Any number of Troopers can each have their blade replaced with 1 tool.",
				"If a Trooper is not equipped with a power weapon, its tool can be replaced with 1 power weapon.",
			],
		);

		expect(weapons.get("Power weapon")).toEqual({ replaces: ["Tool"] });
	});

	test("count the weapons that models give up and take", () => {
		const weapons = importSwaps(
			[ranged("Missile launcher"), ranged("Cannon")],
			"Every model is equipped with: 2 missile launchers; cannon.",
			[
				"Any number of Troopers can each have their 2 missile launchers and cannon replaced with 1 missile launcher and 2 cannons.",
			],
		);

		// Three weapons for three, so nothing is added.
		expect(weapons.get("Cannon")).toEqual({ replaces: ["Missile launcher"] });
		expect(weapons.get("Missile launcher")).toEqual({ replaces: [] });
	});

	test("keep the names of weapons with an and in them whole", () => {
		const weapons = importSwaps(
			[ranged("Boltgun"), ranged("Shotgun"), melee("Knives and fists")],
			"Every model is equipped with: boltgun; close combat weapon.",
			[
				"Any number of Troopers can each have their boltgun replaced with 1 shotgun and 1 knives and fists.",
			],
		);

		expect(weapons.get("Shotgun")).toEqual({
			replaces: ["Boltgun"],
			comesWith: ["Knives and fists"],
		});
	});

	test("give up one weapon or another", () => {
		const weapons = importSwaps(
			[ranged("Autocannon"), ranged("Lascannon"), ranged("Heavy bolter")],
			"Every model is equipped with: autocannon.",
			[
				"Any number of Troopers can each have their autocannon or lascannon replaced with one of the following:<ul><li>1 autocannon</li><li>1 heavy bolter</li><li>1 lascannon</li></ul>",
			],
		);

		expect(weapons.get("Autocannon")).toEqual({ replaces: ["Lascannon"] });
		expect(weapons.get("Heavy bolter")).toEqual({
			replaces: ["Autocannon", "Lascannon"],
		});
	});

	test("are read loosely if they are a list of swaps", () => {
		const weapons = importSwaps(
			[ranged("Blaster"), ranged("Flamer"), ranged("Rail rifle")],
			"Every model is equipped with: blaster.",
			[
				"You can select one of the following options:<ul><li>1 Trooper can replace its blaster with 1 flamer</li><li>1 Trooper can replace its blaster with 1 rail rifle</li></ul>",
			],
		);

		expect(weapons.get("Flamer")).toEqual({ replaces: ["Blaster"] });
		expect(weapons.get("Rail rifle")).toEqual({ replaces: ["Blaster"] });
	});

	test("can swap a weapon or add another", () => {
		const weapons = importSwaps(
			[ranged("Combi-bolter"), ranged("Combi-weapon"), ranged("Meltagun")],
			"Every model is equipped with: combi-bolter.",
			[
				"Up to 2 Troopers can each have their combi-bolter replaced with 1 combi-weapon, or can be equipped with one of the following:<ul><li>1 meltagun</li></ul>",
			],
		);

		expect(weapons.get("Combi-weapon")).toEqual({
			replaces: ["Combi-bolter"],
		});
		expect(weapons.get("Meltagun")).toEqual({ replaces: [], options: [1] });
	});
});

test.each([
	["INFANTRY", 0],
	["MONSTER", 1],
	["VEHICLE", 1],
])(
	"pistols are used together with other guns only by Monsters and Vehicles: %s",
	(keyword, count) => {
		const weapons = importWeapons(
			[
				ranged("Rifle"),
				{ ...ranged("Pistol"), description: "pistol" },
				melee("Knife"),
			],
			[],
			"Every model is equipped with: rifle; pistol; knife.",
			[createModel("Trooper", 5)],
			[keyword],
		);

		expect(weapons.map(({ name, used }) => [name, used])).toEqual([
			["Rifle", [1]],
			["Pistol", [count]],
			["Knife", [1]],
		]);
	},
);
