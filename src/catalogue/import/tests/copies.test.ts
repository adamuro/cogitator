import { expect, test } from "@jest/globals";
import type { Unit } from "@/catalogue/types";
import { mergeCopies } from "../copies";

function createUnit(
	id: string,
	name: string,
	leads: string[] = [],
	stratagems: string[] = [],
): Unit {
	return {
		id,
		name,
		faction: "Adeptus Mechanicus",
		armies: ["Adeptus Mechanicus"],
		points: [],
		keywords: [],
		models: [],
		weapons: [],
		abilities: [],
		leads,
		stratagems,
	};
}

test("copies of a unit are merged with the original", () => {
	const units = mergeCopies([
		createUnit("3", "Rangers"),
		createUnit("4", "Marshal", ["3"]),
		createUnit("1", "Rangers"),
		createUnit("2", "Marshal", ["1", "5"]),
		createUnit("5", "Vanguard"),
	]);

	expect(units.map(({ id, leads }) => [id, leads])).toEqual([
		["1", []],
		["2", ["1", "5"]],
		["5", []],
	]);
});

test("the original can use the stratagems of its copies", () => {
	const units = mergeCopies([
		createUnit("1", "Rangers", [], ["mechanicus", "both"]),
		createUnit("2", "Rangers", [], ["knights", "both"]),
	]);

	expect(units.map(({ stratagems }) => stratagems)).toEqual([
		["mechanicus", "both", "knights"],
	]);
});

test("copies can write the name of a unit differently", () => {
	const units = mergeCopies([
		createUnit("1", "Death Korps of Krieg"),
		createUnit("2", "Death Korps Of Krieg"),
	]);

	expect(units.map(({ name }) => name)).toEqual(["Death Korps of Krieg"]);
});
