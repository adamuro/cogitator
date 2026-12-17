import { describe, expect, it } from "@jest/globals";
import type { WeaponLimit } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { BattleUnit } from "../types";
import {
	attachUnit,
	createCustomUnit,
	createWeapon as createCustomWeapon,
	createModel,
	createUnit,
	detachUnit,
	fitModels,
	getDatasheetAbilities,
	getDice,
	getMaxWeaponCount,
	getModifiers,
	getSubstitute,
	getWeaponCount,
	getWeaponModifiers,
	getWeaponName,
	groupByPart,
	joinUnit,
	reorderItems,
	replaceItem,
	setModelCount,
	setSubstitute,
	setWeaponCount,
	toggleModifier,
	toggleWeaponModifier,
} from "../unit";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

function count(unit: BattleUnit, name: string, type?: string): number {
	return getWeaponCount(unit, getWeapon(unit, name, type));
}

describe("weapons", () => {
	const squad = createUnit(
		createSquad({
			weapons: [
				createWeapon(),
				createWeapon({ name: "Plasma gun", used: [0], replaces: ["Rifle"] }),
			],
		}),
	);
	const withPlasma = setWeaponCount(squad, getWeapon(squad, "Plasma gun"), 2);

	it("depend on the number of models", () => {
		const models = squad.models.map((model) => ({ ...model, count: 10 }));

		expect(count(squad, "Rifle")).toBe(5);
		expect(count({ ...squad, models }, "Rifle")).toBe(10);
	});

	it("are given up for other weapons", () => {
		expect(count(withPlasma, "Plasma gun")).toBe(2);
		expect(count(withPlasma, "Rifle")).toBe(3);
	});

	it("come back when the other weapon is removed", () => {
		const plasma = getWeapon(withPlasma, "Plasma gun");

		expect(count(setWeaponCount(withPlasma, plasma, 0), "Rifle")).toBe(5);
	});

	it("can be removed without getting another weapon", () => {
		const fewer = setWeaponCount(squad, getWeapon(squad, "Rifle"), 3);

		expect(count(fewer, "Rifle")).toBe(3);
		expect(count(fewer, "Plasma gun")).toBe(0);
	});

	describe("that can replace each other", () => {
		// Like battlesuits, whose models each have a missile pod and a plasma rifle, and can swap either.
		const suits = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Missile pod", replaces: ["Plasma rifle"] }),
					createWeapon({ name: "Plasma rifle", replaces: ["Missile pod"] }),
				],
			}),
		);
		const set = (unit: BattleUnit, name: string, value: number) =>
			setWeaponCount(unit, getWeapon(unit, name), value);
		const counts = (unit: BattleUnit) => [
			count(unit, "Missile pod"),
			count(unit, "Plasma rifle"),
		];
		const noPlasma = set(suits, "Plasma rifle", 0);

		it("fill free hands before others are given up", () => {
			expect(counts(noPlasma)).toEqual([5, 0]);
			expect(counts(set(noPlasma, "Plasma rifle", 1))).toEqual([5, 1]);
			expect(counts(set(noPlasma, "Plasma rifle", 5))).toEqual([5, 5]);
			expect(counts(set(noPlasma, "Plasma rifle", 7))).toEqual([3, 7]);
		});

		it("are given up for each other when every hand is full", () => {
			const missiles = set(suits, "Missile pod", 10);
			const mixed = set(suits, "Missile pod", 8);

			expect(counts(missiles)).toEqual([10, 0]);
			expect(counts(mixed)).toEqual([8, 2]);
			// Those that some models still have come back, but not those that every model gave up.
			expect(counts(set(mixed, "Missile pod", 6))).toEqual([6, 4]);
			expect(counts(set(missiles, "Missile pod", 6))).toEqual([6, 0]);
		});

		it("don't come back if they weren't given up", () => {
			const more = set(noPlasma, "Missile pod", 6);

			expect(counts(more)).toEqual([6, 0]);
			expect(counts(set(more, "Missile pod", 5))).toEqual([5, 0]);
		});

		it("never become more than the models can hold", () => {
			const plasma = getWeapon(suits, "Plasma rifle");
			const tooMany = set(suits, "Plasma rifle", 15);

			expect(getMaxWeaponCount(suits, plasma)).toBe(10);
			expect(counts(tooMany)).toEqual([0, 10]);
			expect(counts(set(tooMany, "Plasma rifle", 9))).toEqual([0, 9]);
		});

		it("are left out if they were added and some models are gone", () => {
			const plasma = set(suits, "Plasma rifle", 10);
			const [model] = plasma.models;
			if (!model) throw new Error("The unit has no models.");
			const fewer = setModelCount(plasma, model, 3);

			expect(counts(fewer)).toEqual([0, 6]);
			expect(counts(setModelCount(fewer, model, 5))).toEqual([0, 10]);
		});

		it("are kept within the limit if too many were saved before", () => {
			const [missiles, plasma] = suits.weapons;
			if (!missiles || !plasma) throw new Error("The unit has no weapons.");
			const weapons = replaceItem(
				replaceItem(suits.weapons, { ...missiles, extra: -5 }),
				{ ...plasma, extra: 10 },
			);
			const saved = { ...suits, weapons };

			expect(counts(saved)).toEqual([0, 10]);
			expect(counts(set(saved, "Plasma rifle", 9))).toEqual([0, 9]);
		});
	});

	it("that nobody uses at first fit once in each model's hands", () => {
		const squad = createUnit(
			createSquad({ weapons: [createWeapon({ name: "Pistol", used: [0] })] }),
		);
		const pistol = getWeapon(squad, "Pistol");

		expect(getMaxWeaponCount(squad, pistol)).toBe(5);
		expect(count(setWeaponCount(squad, pistol, 8), "Pistol")).toBe(5);
	});

	it("are swapped for both shooting and fighting", () => {
		const swap = { used: [0], replaces: ["Axe"] };
		const guard = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Axe" }),
					createWeapon({ name: "Spear", ...swap }),
					createWeapon({ name: "Axe", type: "melee" }),
					createWeapon({ name: "Spear", type: "melee", ...swap }),
				],
			}),
		);
		const changed = setWeaponCount(guard, getWeapon(guard, "Spear"), 1);

		expect(count(changed, "Spear", "melee")).toBe(1);
		expect(count(changed, "Axe", "melee")).toBe(4);
	});
});

describe("weapons that wargear options limit", () => {
	const set = (unit: BattleUnit, name: string, value: number) =>
		setWeaponCount(unit, getWeapon(unit, name), value);
	const getMax = (unit: BattleUnit, name: string) =>
		getMaxWeaponCount(unit, getWeapon(unit, name));
	const resize = (unit: BattleUnit, value: number) => {
		const [model] = unit.models;
		if (!model) throw new Error("The unit has no models.");
		return setModelCount(unit, model, value);
	};

	describe("that a model can take more of", () => {
		// Like a battlesuit commander, who can swap its burst cannon and take three more weapons.
		const added = [{ option: 1, amount: { count: 3 } }];
		const swap = { used: [0], replaces: ["Burst cannon"], added };
		const commander = createUnit(
			createSquad({
				models: [
					{
						name: "Commander",
						count: 1,
						maxCount: 1,
						toughness: 5,
						wounds: 6,
						save: 3,
					},
				],
				weapons: [
					createWeapon({
						name: "Burst cannon",
						limit: { offered: [{ count: 3 }] },
						added,
					}),
					createWeapon({
						name: "Missile pod",
						...swap,
						limit: { offered: [{ count: 1 }, { count: 3 }] },
					}),
					createWeapon({
						name: "Ion blaster",
						...swap,
						limit: { offered: [{ count: 1 }, { count: 1 }], unique: true },
					}),
				],
			}),
		);
		const counts = (unit: BattleUnit) =>
			["Burst cannon", "Missile pod", "Ion blaster"].map((name) =>
				count(unit, name),
			);

		it("can be added to what it has", () => {
			expect(getMax(commander, "Missile pod")).toBe(4);
			expect(counts(set(commander, "Missile pod", 3))).toEqual([1, 3, 0]);
			expect(counts(set(commander, "Missile pod", 4))).toEqual([0, 4, 0]);
		});

		it("never make more weapons than the options allow in all", () => {
			const full = set(set(commander, "Missile pod", 2), "Ion blaster", 1);

			expect(counts(full)).toEqual([1, 2, 1]);
			expect(counts(set(full, "Missile pod", 3))).toEqual([0, 3, 1]);
			expect(counts(set(full, "Missile pod", 9))).toEqual([0, 3, 1]);
		});

		it("are only taken once if the model can't have two", () => {
			expect(getMax(commander, "Ion blaster")).toBe(1);
			expect(counts(set(commander, "Ion blaster", 3))).toEqual([1, 0, 1]);
		});

		it("leave a free slot when one is removed, rather than bring back what the model gave up", () => {
			const full = set(set(commander, "Ion blaster", 1), "Missile pod", 3);
			const fewer = set(full, "Missile pod", 2);

			expect(counts(full)).toEqual([0, 3, 1]);
			expect(counts(fewer)).toEqual([0, 2, 1]);
			expect(getMax(fewer, "Burst cannon")).toBe(1);
		});
	});

	it("depend on how many models can take them", () => {
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({
						name: "Plasma gun",
						used: [0],
						replaces: ["Rifle"],
						limit: { offered: [{ count: 1, per: 5 }] },
					}),
				],
			}),
		);

		expect(getMax(squad, "Plasma gun")).toBe(1);
		expect(getMax(resize(squad, 10), "Plasma gun")).toBe(2);

		// Models that can't keep theirs get their rifles back.
		const fewer = resize(set(resize(squad, 10), "Plasma gun", 2), 5);
		expect([count(fewer, "Rifle"), count(fewer, "Plasma gun")]).toEqual([4, 1]);
	});

	it("can be only for units of some sizes", () => {
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({
						name: "Flamer",
						used: [0],
						replaces: ["Rifle"],
						limit: { offered: [{ count: 1, size: { min: 10 } }] },
					}),
				],
			}),
		);
		const counts = (unit: BattleUnit) => [
			count(unit, "Rifle"),
			count(unit, "Flamer"),
		];
		expect(getMax(squad, "Flamer")).toBe(0);

		const armed = set(resize(squad, 10), "Flamer", 1);
		expect(counts(armed)).toEqual([9, 1]);
		// The flamer comes back with the models.
		const fewer = resize(armed, 5);
		expect(counts(fewer)).toEqual([5, 0]);
		expect(counts(resize(fewer, 10))).toEqual([9, 1]);
	});

	it("stay with every model that took them when the unit gets smaller", () => {
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({
						name: "Pistol",
						used: [0],
						replaces: ["Rifle"],
						limit: { offered: [{ count: 1, per: 1 }] },
					}),
				],
			}),
		);

		const armed = set(resize(squad, 10), "Pistol", 10);
		expect(count(resize(armed, 5), "Pistol")).toBe(5);
		expect(count(resize(armed, 5), "Rifle")).toBe(0);
	});

	it("can be kept to fewer for the whole unit", () => {
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({
						name: "Flamer",
						used: [0],
						replaces: ["Rifle"],
						limit: {
							offered: [{ count: 1, per: 1 }],
							max: [{ count: 1 }, { count: 1, per: 10 }],
						},
					}),
				],
			}),
		);

		expect(getMax(squad, "Flamer")).toBe(1);
		expect(getMax(resize(squad, 10), "Flamer")).toBe(2);
	});

	it("can be for one type of model only", () => {
		const [trooper] = createSquad().models;
		if (!trooper) throw new Error("The squad has no models.");
		const squad = createUnit(
			createSquad({
				models: [
					{ ...trooper, name: "Sergeant", count: 1, maxCount: 1 },
					trooper,
				],
				weapons: [
					createWeapon({ used: [1, 1] }),
					createWeapon({
						name: "Plasma pistol",
						used: [0, 0],
						replaces: ["Rifle"],
						limit: { offered: [{ count: 1, model: 0 }] },
					}),
				],
			}),
		);

		const sergeant = squad.models.find(({ name }) => name === "Sergeant");
		if (!sergeant) throw new Error("The squad has no Sergeant.");
		const withoutSergeant = setModelCount(squad, sergeant, 0);

		expect(getMax(squad, "Plasma pistol")).toBe(1);
		expect(getMax(resize(squad, 10), "Plasma pistol")).toBe(1);
		expect(getMax(withoutSergeant, "Plasma pistol")).toBe(0);
	});
});

describe("weapons that options swap as a set", () => {
	const set = (unit: BattleUnit, name: string, value: number) =>
		setWeaponCount(unit, getWeapon(unit, name), value);
	const counts = (unit: BattleUnit) =>
		Object.fromEntries(
			unit.weapons.map((weapon) => [weapon.name, getWeaponCount(unit, weapon)]),
		);
	const onePerFive = { offered: [{ count: 1, per: 5 }] };

	it("are given up one for one, even if another choice adds a weapon", () => {
		// Terminators can swap their storm bolters for assault cannons, or keep them and take missile launchers.
		const terminators = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Storm bolter" }),
					createWeapon({
						name: "Assault cannon",
						used: [0],
						replaces: ["Storm bolter"],
						limit: { offered: [{ count: 3 }] },
					}),
					createWeapon({
						name: "Missile launcher",
						used: [0],
						added: [{ option: 0, amount: { count: 3 } }],
						limit: { offered: [{ count: 3 }] },
					}),
				],
			}),
		);

		const cannon = set(terminators, "Assault cannon", 1);
		expect(counts(cannon)).toEqual({
			"Storm bolter": 4,
			"Assault cannon": 1,
			"Missile launcher": 0,
		});
		expect(counts(set(cannon, "Missile launcher", 1))).toEqual({
			"Storm bolter": 4,
			"Assault cannon": 1,
			"Missile launcher": 1,
		});
	});

	it("don't take the room of a weapon that an option adds", () => {
		// The Exarch can take a second catapult, or swap its catapult for a pistol and a sword.
		const avengers = createUnit(
			createSquad({
				models: [
					{
						name: "Exarch",
						count: 1,
						maxCount: 1,
						toughness: 3,
						wounds: 2,
						save: 4,
					},
					{
						name: "Avenger",
						count: 4,
						maxCount: 9,
						toughness: 3,
						wounds: 1,
						save: 4,
					},
				],
				weapons: [
					createWeapon({
						name: "Catapult",
						used: [1, 1],
						added: [{ option: 1, amount: { count: 1, model: 0 } }],
						limit: { offered: [{ count: 1, model: 0 }] },
					}),
					createWeapon({
						name: "Pistol",
						used: [0, 0],
						replaces: ["Catapult"],
						limit: { offered: [{ count: 1, model: 0 }] },
					}),
					createWeapon({ name: "Knife", type: "melee", used: [1, 1] }),
					createWeapon({
						name: "Sword",
						type: "melee",
						used: [0, 0],
						added: [{ option: 0, amount: { count: 1, model: 0 } }],
						comesWith: ["Pistol"],
						limit: { offered: [{ count: 1, model: 0 }] },
					}),
				],
			}),
		);

		expect(counts(set(avengers, "Sword", 1))).toEqual({
			Catapult: 4,
			Pistol: 1,
			Knife: 5,
			Sword: 1,
		});
		expect(counts(set(avengers, "Catapult", 6))).toMatchObject({
			Catapult: 6,
		});
	});

	it("come and go together", () => {
		// Terminators can swap a storm bolter and a power weapon for an assault cannon and a power fist.
		const terminators = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Storm bolter" }),
					createWeapon({
						name: "Assault cannon",
						used: [0],
						replaces: ["Storm bolter"],
						comesWith: ["Power fist"],
						limit: onePerFive,
					}),
					createWeapon({ name: "Power weapon", type: "melee" }),
					createWeapon({
						name: "Power fist",
						type: "melee",
						used: [0],
						replaces: ["Power weapon"],
						comesWith: ["Assault cannon"],
						limit: onePerFive,
					}),
				],
			}),
		);

		const armed = set(terminators, "Assault cannon", 1);
		expect(counts(armed)).toEqual({
			"Storm bolter": 4,
			"Assault cannon": 1,
			"Power weapon": 4,
			"Power fist": 1,
		});
		expect(counts(set(armed, "Power fist", 0))).toEqual(counts(terminators));
	});

	it("take the place of what the models give up, even if another option adds them", () => {
		// Wracks can swap their twin tools for a hexrifle and a tool, and the Acothyst for a power weapon and a tool.
		const wracks = createUnit(
			createSquad({
				models: [
					{
						name: "Acothyst",
						count: 1,
						maxCount: 1,
						toughness: 4,
						wounds: 2,
						save: 6,
					},
					{
						name: "Wrack",
						count: 4,
						maxCount: 9,
						toughness: 4,
						wounds: 2,
						save: 6,
					},
				],
				weapons: [
					createWeapon({ name: "Twin tools", type: "melee", used: [1, 1] }),
					createWeapon({
						name: "Tool",
						type: "melee",
						used: [0, 0],
						replaces: ["Twin tools"],
						added: [{ option: 1, amount: { count: 1, model: 0 } }],
						limit: {
							offered: [
								{ count: 1, per: 5 },
								{ count: 1, model: 0 },
							],
						},
					}),
					createWeapon({
						name: "Power weapon",
						type: "melee",
						used: [0, 0],
						replaces: ["Twin tools", "Tool"],
						limit: { offered: [{ count: 1, model: 0 }] },
					}),
					createWeapon({
						name: "Hexrifle",
						used: [0, 0],
						added: [{ option: 0, amount: { count: 1, per: 5 } }],
						comesWith: ["Tool"],
						comesInPlace: ["Tool"],
						limit: onePerFive,
					}),
				],
			}),
		);

		const armed = set(wracks, "Hexrifle", 1);
		expect(counts(armed)).toEqual({
			"Twin tools": 4,
			Tool: 1,
			"Power weapon": 0,
			Hexrifle: 1,
		});
		expect(counts(set(armed, "Hexrifle", 0))).toEqual(counts(wracks));

		// The Acothyst's power weapon still replaces twin tools, and its tool still has room.
		const powered = set(armed, "Power weapon", 1);
		expect(counts(powered)).toEqual({
			"Twin tools": 3,
			Tool: 1,
			"Power weapon": 1,
			Hexrifle: 1,
		});
		const led = set(powered, "Tool", 2);
		expect(counts(led)).toEqual({
			"Twin tools": 3,
			Tool: 2,
			"Power weapon": 1,
			Hexrifle: 1,
		});
		expect(counts(set(led, "Hexrifle", 0))).toEqual({
			"Twin tools": 4,
			Tool: 1,
			"Power weapon": 1,
			Hexrifle: 0,
		});

		// A unit that becomes too small for a hexrifle loses its tool too, and gets its twin tools back.
		const wrack = wracks.models.find(({ name }) => name === "Wrack");
		if (!wrack) throw new Error("The unit has no Wracks.");
		const full = set(setModelCount(wracks, wrack, 9), "Hexrifle", 2);
		expect(counts(setModelCount(full, wrack, 4))).toEqual({
			"Twin tools": 4,
			Tool: 1,
			"Power weapon": 0,
			Hexrifle: 1,
		});
	});

	describe("for a weapon of another type", () => {
		// Nobz can swap their krumpas and shootas for big choppas, or their shootas for kombi-rokkits.
		const nobz = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Shoota" }),
					createWeapon({
						name: "Kombi-rokkit",
						used: [0],
						replaces: ["Shoota"],
					}),
					createWeapon({ name: "Krumpa", type: "melee" }),
					createWeapon({
						name: "Big choppa",
						type: "melee",
						used: [0],
						replaces: ["Krumpa", "Shoota"],
						limit: onePerFive,
					}),
				],
			}),
		);

		it("are given up, and taken back without it", () => {
			const armed = set(nobz, "Big choppa", 1);
			expect(counts(armed)).toEqual({
				Shoota: 4,
				"Kombi-rokkit": 0,
				Krumpa: 4,
				"Big choppa": 1,
			});
			// The model with the big choppa has no hand left for a kombi-rokkit.
			expect(getMaxWeaponCount(armed, getWeapon(armed, "Kombi-rokkit"))).toBe(
				4,
			);
			expect(counts(set(armed, "Big choppa", 0))).toEqual(counts(nobz));
		});

		it("stay with models that have a free hand", () => {
			const unarmed = set(nobz, "Shoota", 4);
			expect(counts(set(unarmed, "Big choppa", 1))).toEqual({
				Shoota: 4,
				"Kombi-rokkit": 0,
				Krumpa: 4,
				"Big choppa": 1,
			});
		});

		it("don't come back once the models gave all of them up", () => {
			// A Nob on its own, which can swap both its weapons for a big choppa.
			const choppa = createUnit(
				createSquad({
					models: [
						{
							name: "Nob",
							count: 1,
							maxCount: 1,
							toughness: 5,
							wounds: 2,
							save: 4,
						},
					],
					weapons: [
						createWeapon({ name: "Shoota" }),
						createWeapon({ name: "Krumpa", type: "melee" }),
						createWeapon({
							name: "Big choppa",
							type: "melee",
							used: [0],
							replaces: ["Krumpa", "Shoota"],
						}),
					],
				}),
			);
			const armed = set(choppa, "Big choppa", 1);

			expect(counts(armed)).toEqual({ Shoota: 0, Krumpa: 0, "Big choppa": 1 });
			expect(counts(set(armed, "Big choppa", 0))).toEqual({
				Shoota: 0,
				Krumpa: 0,
				"Big choppa": 0,
			});
		});

		it("take the place of what replaced those weapons", () => {
			const swapped = set(nobz, "Kombi-rokkit", 5);
			const armed = set(swapped, "Big choppa", 1);
			expect(counts(armed)).toEqual({
				Shoota: 0,
				"Kombi-rokkit": 4,
				Krumpa: 4,
				"Big choppa": 1,
			});
			expect(counts(set(armed, "Big choppa", 0))).toEqual(counts(swapped));
		});
	});
});

describe("weapons that options offer to choose between", () => {
	const set = (unit: BattleUnit, name: string, value: number, type?: string) =>
		setWeaponCount(unit, getWeapon(unit, name, type), value);
	const getMax = (unit: BattleUnit, name: string, type?: string) =>
		getMaxWeaponCount(unit, getWeapon(unit, name, type));
	const counts = (unit: BattleUnit) =>
		Object.fromEntries(
			unit.weapons.map((weapon) => [weapon.name, getWeaponCount(unit, weapon)]),
		);
	const one = { count: 1 };
	/** What lists such as "1 model's rifle can be replaced with one of the following" allow of each weapon on them. */
	const onLists = (...options: number[]): WeaponLimit => ({
		offered: options.map(() => one),
		shared: options.map((option) => ({ option, amount: one, room: one })),
	});

	describe("that only one model can take", () => {
		// The Exarch can swap its reaper launcher for one of three other weapons.
		const exarch = { count: 1, model: 0 };
		const listed: WeaponLimit = {
			offered: [exarch],
			shared: [{ option: 0, amount: exarch, room: exarch }],
		};
		const choices = ["Missile launcher", "Tempest launcher", "Shuriken cannon"];
		const createReapers = (limit: WeaponLimit) =>
			createUnit(
				createSquad({
					models: [
						{
							name: "Exarch",
							count: 1,
							maxCount: 1,
							toughness: 3,
							wounds: 2,
							save: 3,
						},
						{
							name: "Reaper",
							count: 4,
							maxCount: 9,
							toughness: 3,
							wounds: 1,
							save: 3,
						},
					],
					weapons: [
						createWeapon({ name: "Reaper launcher", used: [1, 1] }),
						...choices.map((name) =>
							createWeapon({
								name,
								used: [0, 0],
								replaces: ["Reaper launcher"],
								limit,
							}),
						),
					],
				}),
			);
		const reapers = createReapers(listed);

		it("can't be taken together", () => {
			const armed = set(reapers, "Missile launcher", 1);

			expect(choices.map((name) => getMax(armed, name))).toEqual([1, 0, 0]);
			expect(counts(set(armed, "Tempest launcher", 1))).toEqual(counts(armed));
			expect(
				choices.map((name) => getMax(set(armed, "Missile launcher", 0), name)),
			).toEqual([1, 1, 1]);
		});

		it("are left out in the order of the list if more were saved before", () => {
			// Before lists were understood, the Exarch could take every weapon, at the cost of other models' launchers.
			const old = choices.reduce(
				(unit, name) => set(unit, name, 1),
				createReapers({ offered: [exarch] }),
			);
			expect(counts(old)).toEqual({
				"Reaper launcher": 2,
				"Missile launcher": 1,
				"Tempest launcher": 1,
				"Shuriken cannon": 1,
			});

			const weapons = old.weapons.map((weapon) =>
				choices.includes(weapon.name) ? { ...weapon, limit: listed } : weapon,
			);
			const refreshed = { ...old, weapons };
			expect(counts(refreshed)).toEqual({
				"Reaper launcher": 4,
				"Missile launcher": 1,
				"Tempest launcher": 0,
				"Shuriken cannon": 0,
			});
			// Like other weapons that are left out, they come back once there's room for them.
			expect(counts(set(refreshed, "Missile launcher", 0))).toEqual({
				"Reaper launcher": 4,
				"Missile launcher": 0,
				"Tempest launcher": 1,
				"Shuriken cannon": 0,
			});
		});
	});

	it("move to another list that offers them to make room", () => {
		// 1 model can take a flamer or a heavy bolter, and another one a flamer or a meltagun.
		const swap = { used: [0], replaces: ["Rifle"] };
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({ name: "Flamer", ...swap, limit: onLists(0, 1) }),
					createWeapon({ name: "Heavy bolter", ...swap, limit: onLists(0) }),
					createWeapon({ name: "Meltagun", ...swap, limit: onLists(1) }),
				],
			}),
		);

		const flamer = set(squad, "Flamer", 1);
		expect(getMax(flamer, "Heavy bolter")).toBe(1);
		expect(getMax(flamer, "Meltagun")).toBe(1);

		const full = set(flamer, "Heavy bolter", 1);
		expect(counts(full)).toEqual({
			Rifle: 3,
			Flamer: 1,
			"Heavy bolter": 1,
			Meltagun: 0,
		});
		expect(getMax(full, "Flamer")).toBe(1);
		expect(getMax(full, "Meltagun")).toBe(0);
		expect(getMax(set(squad, "Flamer", 2), "Heavy bolter")).toBe(0);
	});

	it("leave the room of their list to weapons that other options give", () => {
		// 1 model can swap its rifle for a flamer, and another one for a flamer or a meltagun.
		const swap = { used: [0], replaces: ["Rifle"] };
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({
						name: "Flamer",
						...swap,
						limit: {
							offered: [one, one],
							shared: [{ option: 1, amount: one, room: one }],
						},
					}),
					createWeapon({ name: "Meltagun", ...swap, limit: onLists(1) }),
				],
			}),
		);

		expect(getMax(set(squad, "Flamer", 1), "Meltagun")).toBe(1);
		expect(getMax(set(squad, "Flamer", 2), "Meltagun")).toBe(0);
		expect(getMax(set(squad, "Meltagun", 1), "Flamer")).toBe(1);
	});

	describe("that a model can take more of", () => {
		// Like a battlesuit commander, who can swap its burst cannon for one of two weapons, and take three more.
		const added = [{ option: 1, amount: { count: 3 } }];
		const swap = { used: [0], replaces: ["Burst cannon"], added };
		const first = { option: 0, amount: one, room: one };
		const second = { option: 1, amount: { count: 3 }, room: { count: 3 } };
		const commander = createUnit(
			createSquad({
				models: [
					{
						name: "Commander",
						count: 1,
						maxCount: 1,
						toughness: 5,
						wounds: 6,
						save: 3,
					},
				],
				weapons: [
					createWeapon({
						name: "Burst cannon",
						limit: { offered: [{ count: 3 }], shared: [second] },
						added,
					}),
					createWeapon({
						name: "Missile pod",
						...swap,
						limit: { offered: [one, { count: 3 }], shared: [first, second] },
					}),
					createWeapon({
						name: "Ion blaster",
						...swap,
						limit: {
							offered: [one, one],
							unique: true,
							shared: [first, { ...second, amount: one }],
						},
					}),
				],
			}),
		);
		const counts = (unit: BattleUnit) =>
			["Burst cannon", "Missile pod", "Ion blaster"].map((name) =>
				count(unit, name),
			);

		it("are taken as before", () => {
			expect(getMax(commander, "Missile pod")).toBe(4);
			expect(counts(set(commander, "Missile pod", 4))).toEqual([0, 4, 0]);
			expect(getMax(commander, "Ion blaster")).toBe(1);

			const full = set(set(commander, "Missile pod", 2), "Ion blaster", 1);
			expect(counts(full)).toEqual([1, 2, 1]);
			expect(counts(set(full, "Missile pod", 9))).toEqual([0, 3, 1]);
		});

		it("can take the place of others from the same list", () => {
			const cannons = set(commander, "Burst cannon", 4);
			expect(counts(cannons)).toEqual([4, 0, 0]);

			expect(getMax(cannons, "Missile pod")).toBe(4);
			expect(counts(set(cannons, "Missile pod", 2))).toEqual([2, 2, 0]);
			expect(counts(set(cannons, "Missile pod", 4))).toEqual([0, 4, 0]);
			expect(counts(set(cannons, "Ion blaster", 1))).toEqual([3, 0, 1]);
		});
	});

	it("count once if they can shoot as well as fight", () => {
		// 1 model can swap its axe for a spear, which shoots and fights, or for a glaive.
		const swap = { used: [0], replaces: ["Axe"], limit: onLists(0) };
		const guard = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Axe" }),
					createWeapon({ name: "Spear", ...swap }),
					createWeapon({ name: "Axe", type: "melee" }),
					createWeapon({ name: "Spear", type: "melee", ...swap }),
					createWeapon({ name: "Glaive", type: "melee", ...swap }),
				],
			}),
		);

		const spear = set(guard, "Spear", 1);
		expect(count(spear, "Spear")).toBe(1);
		expect(count(spear, "Spear", "melee")).toBe(1);
		expect(getMax(spear, "Spear", "melee")).toBe(1);
		expect(getMax(spear, "Glaive")).toBe(0);
		expect(getMax(set(spear, "Spear", 0), "Glaive")).toBe(1);
	});
});

describe("modifiers", () => {
	const squad = createUnit(createSquad());
	const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
	const plusOne: Effect = { type: "hitRoll", value: 1 };

	it("can be added to every weapon and removed again", () => {
		const one = toggleModifier(squad, "attack", lethal);
		const both = toggleModifier(one, "attack", plusOne);

		expect(getModifiers(both, "attack")).toEqual([lethal, plusOne]);
		expect(getModifiers(both, "defence")).toEqual([]);
		expect(
			getModifiers(toggleModifier(both, "attack", lethal), "attack"),
		).toEqual([plusOne]);
	});

	it("can change a single weapon, including its own abilities", () => {
		const [profile] = createWeapon().profiles;
		if (!profile) throw new Error("The weapon needs a profile.");

		const profiles = [{ ...profile, keywords: ["LETHAL HITS"] }];
		const weapon = getWeapon(
			createUnit(createSquad({ weapons: [createWeapon({ profiles })] })),
			"Rifle",
		);
		const changed = toggleWeaponModifier(
			toggleWeaponModifier(weapon, lethal),
			plusOne,
		);

		expect(getWeaponModifiers(weapon)).toEqual([lethal]);
		expect(getWeaponModifiers(changed)).toEqual([plusOne]);
	});

	it("leaves out abilities that don't change the result", () => {
		const [profile] = createWeapon().profiles;
		if (!profile) throw new Error("The weapon needs a profile.");

		const keywords = ["ASSAULT", "LETHAL HITS", "ONE SHOT", "C'TAN POWER"];
		const weapon = getWeapon(
			createUnit(
				createSquad({
					weapons: [createWeapon({ profiles: [{ ...profile, keywords }] })],
				}),
			),
			"Rifle",
		);

		expect(getWeaponModifiers(weapon)).toEqual([lethal]);
		// They're still there, so a weapon with Extra Attacks is still used.
		const changed = toggleWeaponModifier(weapon, lethal);
		expect(changed.profiles[0]?.keywords).toEqual([
			"ASSAULT",
			"ONE SHOT",
			"C'TAN POWER",
		]);
	});
});

describe("dice that replace a roll", () => {
	const squad = createUnit(createSquad());
	const plusOne: Effect = { type: "hitRoll", value: 1 };

	it("replace each other, so a unit only uses one", () => {
		const withModifier = toggleModifier(squad, "attack", plusOne);
		const hit = setSubstitute(withModifier, "attack", {
			type: "substituteHit",
			value: 6,
		});
		const wound = setSubstitute(hit, "attack", {
			type: "substituteWound",
			value: 4,
		});

		expect(getSubstitute(wound, "attack")).toEqual({
			type: "substituteWound",
			value: 4,
		});
		expect(getModifiers(wound, "attack")).toEqual([
			plusOne,
			{ type: "substituteWound", value: 4 },
		]);
		expect(
			getModifiers(setSubstitute(wound, "attack", null), "attack"),
		).toEqual([plusOne]);
	});

	it("come from the army of a unit's datasheets", () => {
		const sisters = createSquad({ id: "sisters", dice: "Miracle dice" });
		const datasheets = new Map([
			[sisters.id, sisters],
			[squad.parts[0]?.id ?? "", createSquad()],
		]);

		expect(getDice(createUnit(sisters), datasheets, [])).toBe("Miracle dice");
		expect(getDice(squad, datasheets, [])).toBeUndefined();
	});

	it("aren't for allies in another army", () => {
		const aeldari = createSquad({ dice: "Fate dice" });
		const datasheets = new Map([[aeldari.id, aeldari]]);
		const detachment = {
			id: "raiders",
			name: "Raiders",
			army: "Others",
			abilities: [],
			enhancements: [],
		};

		const own = createUnit(aeldari, "Faction");
		expect(getDice(own, datasheets, [])).toBe("Fate dice");
		expect(getDice(own, datasheets, [detachment])).toBeUndefined();
		const ally = createUnit(aeldari, "Others");
		expect(getDice(ally, datasheets, [])).toBeUndefined();
	});
});

describe("attached characters", () => {
	const leader = createLeader();

	it("join the unit after its other models", () => {
		const unit = attachUnit(createUnit(createSquad()), leader);

		expect(unit.parts.map(({ name }) => name)).toEqual(["Squad", "Leader"]);
		expect(unit.models.map(({ name }) => name)).toEqual(["Trooper", "Leader"]);
		expect(count(unit, "Relic blade")).toBe(1);
	});

	it("are named when they have the same weapons as the unit", () => {
		const weapons = [createWeapon(), createWeapon({ name: "Pistol" })];
		const unit = attachUnit(
			createUnit(createSquad()),
			createLeader({ weapons }),
		);

		expect(unit.weapons.map((weapon) => getWeaponName(unit, weapon))).toEqual([
			"Rifle (Squad)",
			"Knife",
			"Rifle (Leader)",
			"Pistol",
		]);
	});

	it("are only named when the other weapon is used", () => {
		const spare = createWeapon({ used: [0] });
		const unit = attachUnit(
			createUnit(createSquad()),
			createLeader({ weapons: [spare] }),
		);

		expect(getWeaponName(unit, getWeapon(unit, "Rifle"))).toBe("Rifle");
	});

	it("keep their weapons apart, even weapons added later", () => {
		const unit = attachUnit(createUnit(createSquad()), leader);
		const custom = createCustomWeapon(unit, "melee", leader.id);
		const groups = groupByPart(unit.parts, [...unit.weapons, custom]);

		expect(
			groups.map(({ part, items }) => [
				part.name,
				items.map(({ name }) => name),
			]),
		).toEqual([
			["Squad", ["Rifle", "Knife"]],
			["Leader", ["Relic blade", "Custom weapon"]],
		]);
	});

	it("can leave again", () => {
		const squad = createUnit(createSquad());

		expect(detachUnit(attachUnit(squad, leader), leader.id)).toEqual(squad);
	});

	it("keep the weapons that were chosen for them when they join a unit", () => {
		const alone = createUnit(leader);
		const character = setWeaponCount(alone, getWeapon(alone, "Relic blade"), 0);
		const unit = joinUnit(character, createSquad());

		expect(unit.parts.map(({ name }) => name)).toEqual(["Squad", "Leader"]);
		expect(unit.models.map(({ name }) => name)).toEqual(["Trooper", "Leader"]);
		expect(count(unit, "Relic blade")).toBe(0);
		expect(detachUnit(unit, "squad").weapons).toEqual(character.weapons);
	});

	it("show the abilities of their bodyguards that protect them", () => {
		const guards = createUnit(
			createSquad({
				abilities: [
					{
						name: "Bodyguards",
						side: "defence",
						effects: [{ type: "feelNoPain", value: 5 }],
						characters: true,
					},
				],
			}),
		);
		const getNames = (unit: BattleUnit) =>
			getDatasheetAbilities(unit, "defence", "ranged").map(({ name }) => name);

		expect(getNames(guards)).toEqual([]);
		expect(getNames(attachUnit(guards, leader))).toEqual(["Bodyguards"]);
	});
});

describe("models", () => {
	const squad = createUnit(createSquad());
	const [trooper] = squad.models;
	if (!trooper) throw new Error("The squad has no models.");

	it("never become more than the datasheet allows", () => {
		const [more] = setModelCount(squad, trooper, 15).models;

		expect(more?.count).toBe(10);
	});

	it("are brought within the limit if too many were saved before", () => {
		const saved = { ...squad, models: [{ ...trooper, count: 15 }] };

		expect(fitModels(saved).models[0]?.count).toBe(10);
		expect(fitModels(squad)).toBe(squad);
	});
});

describe("custom models and weapons", () => {
	it("get names that charts can tell apart", () => {
		const unit = createCustomUnit("Test");
		const weapon = createCustomWeapon(unit, "ranged");
		const withTwo = { ...unit, weapons: [...unit.weapons, weapon] };

		expect(weapon.name).toBe("Custom weapon 2");
		expect(createCustomWeapon(withTwo, "ranged").name).toBe("Custom weapon 3");
		// Melee weapons are counted on their own.
		expect(createCustomWeapon(withTwo, "melee").name).toBe("Custom weapon 2");
		expect(createModel(unit).name).toBe("Custom model 2");
	});

	it("can have any number of models", () => {
		const unit = createCustomUnit("Test");
		const [model] = unit.models;
		if (!model) throw new Error("The unit has no models.");

		expect(setModelCount(unit, model, 50).models[0]?.count).toBe(50);
	});

	it("can have any number of weapons", () => {
		const unit = createCustomUnit("Test");
		const weapon = getWeapon(unit, "Custom weapon", "ranged");

		expect(count(setWeaponCount(unit, weapon, 50), weapon.name)).toBe(50);
	});
});

describe("sorting some items", () => {
	it("keeps them in the places of the others", () => {
		expect(reorderItems(["a", "x", "b", "y", "c"], ["c", "a", "b"])).toEqual([
			"c",
			"x",
			"a",
			"y",
			"b",
		]);
	});
});
