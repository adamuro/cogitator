import { describe, expect, it } from "@jest/globals";
import {
	createLeader,
	createSquad,
	createWeapon,
	getWeapon,
} from "@/battle/tests/fixtures";
import type { BattleUnit, BattleWargear } from "@/battle/types";
import {
	attachUnit,
	createUnit,
	setModelCount,
	setWargearCount,
	setWeaponCount,
} from "@/battle/unit";
import type { Wargear } from "@/catalogue/types";
import { describeDifferences, describeProblems, getLoadout } from "../describe";

describe("loadouts", () => {
	it("list the weapons that the models attack with by the type of attack, and how many", () => {
		const squad = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({ name: "Plasma gun", used: [0], replaces: ["Rifle"] }),
					createWeapon({ name: "Pistol", used: [0], carried: [1] }),
					createWeapon({ name: "Knife", type: "melee" }),
				],
			}),
		);
		const unit = setWeaponCount(squad, getWeapon(squad, "Plasma gun"), 1);

		expect(getLoadout(unit)).toEqual({
			ranged: [
				{ name: "Rifle", count: 4 },
				{ name: "Plasma gun", count: 1 },
			],
			melee: [{ name: "Knife", count: 5 }],
			wargear: [],
			enhancement: undefined,
		});
	});

	it("list weapons with a profile for each type of attack under both", () => {
		const unit = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Spear" }),
					createWeapon({ name: "Spear", type: "melee" }),
				],
			}),
		);

		expect(getLoadout(unit)).toMatchObject({
			ranged: [{ name: "Spear", count: 5 }],
			melee: [{ name: "Spear", count: 5 }],
		});
	});

	it("add up the weapons that the characters attached to a unit have too", () => {
		const leader = createLeader({
			weapons: [
				createWeapon({ name: "Knife", type: "melee" }),
				createWeapon({ name: "Relic blade", type: "melee" }),
			],
		});
		const unit = attachUnit(createUnit(createSquad()), leader);

		expect(getLoadout(unit).melee).toEqual([
			{ name: "Knife", count: 6 },
			{ name: "Relic blade", count: 1 },
		]);
	});

	it("list the wargear that isn't a weapon too", () => {
		const limit = { option: 0, takers: { count: 1, per: 1 }, each: 1, room: 1 };
		const drones: Wargear[] = [
			{ name: "Gun drone", abilities: [], limit },
			{ name: "Shield drone", abilities: [], limit },
			{ name: "Marker drone", abilities: [], limit },
		];
		const team = createUnit(
			createSquad({
				weapons: [
					createWeapon(),
					createWeapon({ name: "Gun drone", used: [0], wargear: "Gun drone" }),
				],
				wargear: drones,
			}),
		);
		const unit = setWargearCount(
			setWargearCount(team, getWargear(team, "Gun drone"), 2),
			getWargear(team, "Shield drone"),
			1,
		);

		expect(getLoadout(unit)).toMatchObject({
			ranged: [
				{ name: "Rifle", count: 5 },
				{ name: "Gun drone", count: 2 },
			],
			wargear: [{ name: "Shield drone", count: 1 }],
		});
	});

	it("name the enhancement", () => {
		const squad = createUnit(createSquad());
		const unit: BattleUnit = {
			...squad,
			enhancement: {
				id: "relic",
				name: "Relic Armour",
				cost: 10,
				keywords: [],
				models: true,
				abilities: [],
				detachment: "host",
				bearer: squad.parts[0]?.id ?? "",
			},
		};

		expect(getLoadout(unit).enhancement).toBe("Relic Armour");
	});
});

describe("units with the same name", () => {
	const squad = createUnit(
		createSquad({
			weapons: [
				createWeapon(),
				...["Plasma gun", "Meltagun", "Flamer"].map((name) =>
					createWeapon({ name, used: [0], replaces: ["Rifle"] }),
				),
			],
		}),
	);
	const arm = (...names: string[]) =>
		names.reduce(
			(unit, name) => setWeaponCount(unit, getWeapon(unit, name), 1),
			squad,
		);
	const setSize = (unit: BattleUnit, size: number) => {
		const [model] = unit.models;
		return model ? setModelCount(unit, model, size) : unit;
	};

	it("are told apart by their sizes", () => {
		const leader = createUnit(createLeader());

		expect(
			describeDifferences([squad, leader, setSize(arm("Meltagun"), 10)]),
		).toEqual(["5 models", "", "10 models"]);
	});

	it("are told apart by what they have more of if they're the same size", () => {
		expect(
			describeDifferences([
				squad,
				arm("Plasma gun"),
				arm("Meltagun"),
				setSize(squad, 10),
			]),
		).toEqual(["Rifle", "Plasma gun", "Meltagun", "10 models"]);
	});

	it("are told apart by two things if none has one of its own", () => {
		expect(
			describeDifferences([
				arm("Plasma gun", "Meltagun"),
				arm("Meltagun", "Flamer"),
				arm("Plasma gun", "Flamer"),
			]),
		).toEqual([
			"Plasma gun, Meltagun",
			"Meltagun, Flamer",
			"Plasma gun, Flamer",
		]);
	});

	it("have nothing to say if they only have less", () => {
		const relic = {
			id: "relic",
			name: "Relic Armour",
			cost: 10,
			keywords: [],
			models: true,
			abilities: [],
			detachment: "host",
			bearer: "squad",
		};

		expect(
			describeDifferences([squad, { ...squad, enhancement: relic }]),
		).toEqual(["", "Relic Armour"]);
	});
});

describe("problems", () => {
	it("say what wasn't found, and what the unit can't have as many of", () => {
		expect(
			describeProblems([
				{ type: "unknown", name: "Bolt Carbine" },
				{ type: "count", name: "Plasma Pistol", wanted: 7, count: 5 },
				{ type: "unknown", name: "Vexilla" },
				{ type: "unknown", name: "Bolt Carbine" },
				{ type: "models", name: "Intercessor Squad", wanted: 12, count: 10 },
			]),
		).toBe(
			"Not found: Bolt Carbine, Vexilla · Plasma Pistol: 5 of 7 · 10 of 12 models",
		);
	});

	it("are nothing if there are none", () => {
		expect(describeProblems([])).toBe("");
	});
});

function getWargear(unit: BattleUnit, name: string): BattleWargear {
	const wargear = unit.wargear?.find((other) => other.name === name);
	if (!wargear) throw new Error(`The unit has no ${name}.`);
	return wargear;
}
