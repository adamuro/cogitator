import { describe, expect, it } from "@jest/globals";
import { createSquad, createWeapon, getWeapon } from "@/battle/tests/fixtures";
import { createUnit, setWeaponCount } from "@/battle/unit";
import { describeLoadout, describeProblems } from "../describe";

describe("loadouts", () => {
	it("name the weapons that the models attack with, and how many", () => {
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

		expect(describeLoadout(unit)).toBe(
			"4×\u00a0Rifle, 1×\u00a0Plasma gun, 5×\u00a0Knife",
		);
	});

	it("name weapons with a profile for each type of attack once", () => {
		const unit = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Spear" }),
					createWeapon({ name: "Spear", type: "melee" }),
				],
			}),
		);

		expect(describeLoadout(unit)).toBe("5×\u00a0Spear");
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
