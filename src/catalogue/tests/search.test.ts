import { describe, expect, it } from "@jest/globals";
import { createSquad } from "@/battle/tests/fixtures";
import { getArmyUnits, matchesName, searchUnits } from "../search";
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
	]),
	...createArmy("Orks", [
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
		expect(search("orks boy")).toEqual(["Boyz"]);
	});

	it("ignores punctuation", () => {
		expect(search("shield captain")).toEqual(["Shield-Captain"]);
		expect(search("tau fire")).toEqual(["Fire Warriors"]);
	});

	it("puts the closest names first", () => {
		expect(search("captain")).toEqual([
			"Captain in Terminator Armour",
			"Shield-Captain",
		]);
		expect(search("scouts")).toEqual(["Scouts", "Kroot Scouts"]);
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

describe("matchesName", () => {
	it("finds names with every word of the query, whatever the order and the punctuation", () => {
		expect(
			matchesName("Shield-Captain + Custodian Guard", "guard shield"),
		).toBe(true);
		expect(matchesName("Shield-Captain", "shield guard")).toBe(false);
	});
});
