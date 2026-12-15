import { describe, expect, test } from "@jest/globals";
import type { Effect } from "@/simulation/effects";
import type { Ability } from "../../types";
import { addAttack, getWeaponNames, type OwnWeapons } from "../named-weapons";
import { normaliseName } from "../text";

const names = getWeaponNames([
	{ name: "The Wailing Doom", type: "Ranged" },
	{ name: "The Wailing Doom", type: "Melee" },
	{ name: "Reaper chain-cleaver - strike", type: "Melee" },
	{ name: "Reaper chain-cleaver - sweep", type: "Melee" },
	{ name: "exitus rifle", type: "Ranged" },
]);

describe("the names of weapons", () => {
	const find = (name: string) => names.get(normaliseName(name));

	test("are known without their profiles, with the type of their attacks", () => {
		expect(find("Reaper chain-cleaver")).toEqual({
			name: "Reaper chain-cleaver",
			type: "melee",
		});
		expect(find("Exitus rifle")).toEqual({
			name: "Exitus rifle",
			type: "ranged",
		});
	});

	test("are known without their article", () => {
		expect(find("Wailing Doom")?.name).toBe("The Wailing Doom");
	});

	test("have no type if there are weapons of both", () => {
		expect(find("The Wailing Doom")).toEqual({ name: "The Wailing Doom" });
	});
});

describe("abilities for weapons", () => {
	const getWhen = (weapon: string | undefined, own?: OwnWeapons) => {
		const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
		const ability: Ability = {
			name: "Ability",
			side: "attack",
			effects: [lethal],
			...(weapon && { weapon }),
		};
		return addAttack(ability, names, own).effects[0]?.when;
	};

	test("are for the attacks that those make", () => {
		expect(getWhen("Exitus rifle")).toEqual({ attack: "ranged" });
		expect(getWhen("Reaper chain-cleaver - strike")).toEqual({
			attack: "melee",
		});
	});

	test("are for either if the weapons make both", () => {
		expect(getWhen("The Wailing Doom")).toBeUndefined();
		expect(getWhen("Exitus rifle/Reaper chain-cleaver")).toBeUndefined();
		expect(getWhen(undefined)).toBeUndefined();
	});

	test("are about the weapons of their own datasheet first", () => {
		expect(
			getWhen("The Wailing Doom", [
				{ name: "The Wailing Doom", type: "melee" },
			]),
		).toEqual({ attack: "melee" });
	});
});
