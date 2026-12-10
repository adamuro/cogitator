import { describe, expect, test } from "@jest/globals";
import type { ModelProfile, WeaponGroup } from "@/catalogue/types";
import { formatTakers, getModelNames, getWeaponLines } from "../choices";
import { createSquad, createWeapon } from "./fixtures";

const sergeant: ModelProfile = {
	name: "Sergeant",
	count: 1,
	maxCount: 1,
	toughness: 4,
	wounds: 2,
	save: 3,
};
const trooper: ModelProfile = { ...sergeant, name: "Trooper", count: 4 };

/** Two kinds of models: the sergeant has a pistol, everyone a rifle, and tanks have two sponsons. */
const squad = createSquad({
	models: [sergeant, trooper],
	weapons: [
		createWeapon({ name: "Pistol", used: [1, 0] }),
		createWeapon({ name: "Rifle", used: [1, 1] }),
		createWeapon({ name: "Plasma pistol", used: [0, 0] }),
		createWeapon({ name: "Sponson", used: [2, 0] }),
		createWeapon({ name: "Missile", used: [0, 0] }),
		createWeapon({ name: "Power fist", type: "melee", used: [0, 0] }),
	],
});

/** The lines of a group, by what they say. */
function read(group: WeaponGroup): string[] {
	return getWeaponLines(group, squad).map(({ link, weapon, count, note }) =>
		[link, weapon.name, count > 1 && `×${count}`, note && `(${note})`]
			.filter(Boolean)
			.join(" "),
	);
}

describe("lines of weapon groups", () => {
	test("list the models' weapons, then the choices that replace them", () => {
		const lines = read({
			type: "ranged",
			standard: ["Pistol", "Rifle"],
			choices: [
				{ weapons: [{ name: "Plasma pistol", count: 1 }] },
				{
					weapons: [{ name: "Missile", count: 1 }],
					takers: { count: 1, per: 5, model: 1 },
					instead: ["Rifle"],
					with: ["Power fist"],
				},
			],
		});

		// Everyone has the rifle, so only the pistol says whose it is.
		expect(lines).toEqual([
			"Pistol (Sergeant)",
			"and Rifle",
			"or Plasma pistol",
			"or Missile (1 per 5 models · instead of Rifle · with Power fist)",
		]);
	});

	test("leave out who can take a choice if it's the models that have the weapon", () => {
		const lines = read({
			type: "ranged",
			standard: ["Pistol"],
			choices: [
				{
					weapons: [{ name: "Plasma pistol", count: 1 }],
					takers: { count: 1, model: 0 },
				},
				{
					weapons: [{ name: "Missile", count: 1 }],
					takers: { count: 1, model: 1 },
				},
			],
		});

		expect(lines).toEqual([
			"Pistol (Sergeant)",
			"or Plasma pistol",
			"or Missile (Trooper)",
		]);
	});

	test("say how many of a weapon there are, and which weapons a choice gives together", () => {
		const lines = read({
			type: "ranged",
			standard: ["Sponson"],
			choices: [
				{
					weapons: [
						{ name: "Missile", count: 2 },
						{ name: "Plasma pistol", count: 1 },
					],
				},
			],
		});

		expect(lines).toEqual([
			"Sponson ×2 (Sergeant)",
			"or Missile ×2",
			"and Plasma pistol",
		]);
	});

	test("add the choices that models take besides their weapons", () => {
		const choices = [
			{ weapons: [{ name: "Missile", count: 1 }] },
			{ weapons: [{ name: "Plasma pistol", count: 1 }] },
		];

		expect(read({ type: "ranged", standard: [], choices })).toEqual([
			"+ Missile",
			"or Plasma pistol",
		]);
		// Up to two of them can be taken together.
		expect(read({ type: "ranged", standard: [], choices, picks: 2 })).toEqual([
			"+ Missile (up to 2)",
			"+ Plasma pistol",
		]);
	});
});

describe("who can take a choice", () => {
	const models = ["Sergeant", "Trooper"];

	test("is a kind of model, or how many models of the unit", () => {
		expect(formatTakers({ count: 1, model: 0 }, models)).toBe("Sergeant");
		expect(formatTakers({ count: 1 }, models)).toBe("1 model");
		expect(formatTakers({ count: 3 }, models)).toBe("3 models");
		expect(formatTakers({ count: 1, per: 5, model: 1 }, models)).toBe(
			"1 per 5 models",
		);
		expect(formatTakers({ count: 2, per: 1 }, models)).toBe("2 per model");
	});

	test("only in units of some sizes", () => {
		expect(formatTakers({ count: 1, size: { min: 10 } }, models)).toBe(
			"1 model in units of 10+",
		);
		expect(
			formatTakers({ count: 1, per: 5, size: { min: 10, max: 10 } }, models),
		).toBe("1 per 5 models in units of 10");
		expect(formatTakers({ count: 1, size: { max: 5 } }, models)).toBe(
			"1 model in units of up to 5",
		);
	});
});

describe("names of models", () => {
	test("leave out how they start like the unit's name", () => {
		const models = ["Intercessor Sergeant", "Intercessor", "Nob"].map(
			(name) => ({ ...sergeant, name }),
		);

		// A name that would be left with nothing stays whole.
		expect(getModelNames({ name: "Intercessor Squad", models })).toEqual([
			"Sergeant",
			"Intercessor",
			"Nob",
		]);
	});
});
