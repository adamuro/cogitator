import { describe, expect, it } from "@jest/globals";
import { createSquad } from "@/battle/tests/fixtures";
import { getArmyUnits, searchUnits } from "../search";
import type { Unit } from "../types";

function createArmy(army: string, units: Partial<Unit>[]): Unit[] {
	return units.map((unit) =>
		createSquad({ faction: army, armies: [army], ...unit }),
	);
}

const UNITS = [
	...createArmy("Space Marines", [
		{ name: "Captain in Terminator Armour", keywords: ["CHARACTER"] },
		{ name: "Scouts", keywords: ["INFANTRY"] },
		{ name: "Land Raider", keywords: ["VEHICLE"] },
		{ name: "Old Scouts", legends: true },
	]),
	...createArmy("Orks", [
		{ name: "Boyz", legends: true },
		{ name: "Boyz", keywords: ["INFANTRY", "BATTLELINE"] },
	]),
	...createArmy("Adeptus Custodes", [{ name: "Shield-Captain" }]),
	...createArmy("T'au Empire", [
		{ name: "Fire Warriors" },
		{ name: "Kroot Scouts", allyOf: ["Space Marines"] },
	]),
];

function getNames(groups: { title: string; units: Unit[] }[]) {
	return groups.map(({ title, units }) => [
		title,
		...units.map(({ name }) => name),
	]);
}

it("lists every unit of an army", () => {
	expect(getNames(getArmyUnits(UNITS, "Space Marines"))).toEqual([
		["Characters", "Captain in Terminator Armour"],
		["Infantry", "Scouts"],
		["Vehicles", "Land Raider"],
		["Allies", "Kroot Scouts"],
		["Legends", "Old Scouts"],
	]);
});

describe("search", () => {
	const search = (query: string) =>
		searchUnits(UNITS, query).flatMap(({ units }) =>
			units.map(({ name }) => name),
		);

	it("finds units by the words of their name and army", () => {
		expect(search("terminator captain")).toEqual([
			"Captain in Terminator Armour",
		]);
		expect(search("orks boy")).toEqual(["Boyz", "Boyz"]);
	});

	it("ignores punctuation", () => {
		expect(search("shield captain")).toEqual(["Shield-Captain"]);
		expect(search("tau fire")).toEqual(["Fire Warriors"]);
	});

	it("puts the closest names first and old units last", () => {
		expect(search("captain")).toEqual([
			"Captain in Terminator Armour",
			"Shield-Captain",
		]);
		expect(
			searchUnits(UNITS, "boyz")[0]?.units.map(({ legends }) => legends),
		).toEqual([undefined, true]);
	});

	it("starts with the units of the chosen army", () => {
		expect(getNames(searchUnits(UNITS, "captain", "Adeptus Custodes"))).toEqual(
			[
				["Adeptus Custodes", "Shield-Captain"],
				["Other armies", "Captain in Terminator Armour"],
			],
		);
	});
});
