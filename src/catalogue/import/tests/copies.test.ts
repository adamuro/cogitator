import type { Unit } from "@/catalogue/types";
import { expect, test } from "@jest/globals";
import { mergeCopies } from "../copies";

function createUnit(id: string, name: string, leads: string[] = []): Unit {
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
