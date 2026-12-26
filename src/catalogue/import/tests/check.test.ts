import { readFileSync } from "node:fs";
import { describe, expect, test } from "@jest/globals";
import type { Unit } from "../../types";
import {
	type Counts,
	checkTable,
	countData,
	findLosses,
	type ImportedData,
} from "../check";
import { parseTable, TABLES, type Tables } from "../tables";

const NOB: Unit = {
	id: "1",
	name: "Nobz",
	faction: "Orks",
	armies: ["Orks"],
	points: [{ models: 5, cost: 105 }],
	keywords: ["INFANTRY"],
	models: [
		{ name: "Nob", count: 5, maxCount: 10, toughness: 5, wounds: 2, save: 4 },
	],
	weapons: [],
	abilities: [],
	leads: [],
	stratagems: ["1"],
};

function createData(units: Unit[]): ImportedData {
	const empty = Object.keys(TABLES).map((name) => [name, []]);
	const details = units.map(({ id }) => [
		id,
		{ abilities: [], factionKeywords: ["ORKS"] },
	]);
	return {
		tables: Object.fromEntries(empty) as Tables,
		wargear: [],
		catalogue: { updated: "", units, detachments: [], stratagems: [] },
		details: { updated: "", units: Object.fromEntries(details) },
	};
}

describe("a table of the export", () => {
	const check = (text: string) =>
		checkTable("Datasheets_leader", parseTable(text));

	test("is fine with the columns that the import reads, whatever others there are", () => {
		expect(check("line|attached_id|leader_id|\r\n1|2|3|\r\n")).toEqual([]);
	});

	test("needs each of them", () => {
		expect(check("leader_id|unit_id|\n1|2|\n")).toEqual([
			'Datasheets_leader.csv has no column "attached_id".',
		]);
	});

	test("can be a page that says that something went wrong", () => {
		expect(check("<!DOCTYPE html>\n<h1>Not found</h1>")).toEqual([
			"Datasheets_leader.csv isn't a table.",
		]);
	});

	test("can be cut off", () => {
		expect(check("leader_id|attached_id|\n1|2|\n3|")).toEqual([
			"Datasheets_leader.csv ends in the middle of a row.",
		]);
	});

	test("can have lost its rows", () => {
		expect(check("leader_id|attached_id|\n")).toEqual([
			"Datasheets_leader.csv has no rows.",
		]);
	});
});

describe("how much data there is", () => {
	test("only counts what the import could read", () => {
		const [nob] = NOB.models;
		const unread = { ...NOB, id: "2", models: [{ ...nob, toughness: NaN }] };
		const { found, lacking } = countData(createData([NOB, unread as Unit]));
		expect(found).toMatchObject({ units: 2, "units of Orks": 2 });
		expect(lacking).toEqual({
			points: 0,
			keywords: 0,
			"faction keywords": 0,
			Toughness: 1,
			Wounds: 0,
			weapons: 2,
			stratagems: 0,
		});
	});

	test("is compared with numbers for all of it", () => {
		const known: Counts = JSON.parse(
			readFileSync("scripts/unit-counts.json", "utf8"),
		);
		const counts = countData(createData([]));
		const armies = /^units of /;
		expect(
			Object.keys(known.found).filter((name) => !armies.test(name)),
		).toEqual(Object.keys(counts.found));
		expect(Object.keys(known.lacking)).toEqual(Object.keys(counts.lacking));
	});
});

describe("an update", () => {
	const BEFORE: Counts = {
		found: { units: 1000, "profiles with an AP": 3600, "units of Orks": 56 },
		lacking: { weapons: 8 },
	};
	const update = ({ found, lacking }: Partial<Counts>) =>
		findLosses(
			{
				found: { ...BEFORE.found, ...found },
				lacking: { ...BEFORE.lacking, ...lacking },
			},
			BEFORE,
		);

	test("can take some units away and bring others", () => {
		const units = { units: 960, "units of Orks": 45, "units of Squats": 9 };
		expect(update({ found: units })).toEqual([]);
	});

	test("can bring some units whose weapons aren't there yet", () => {
		expect(update({ lacking: { weapons: 20 } })).toEqual([]);
	});

	test("isn't right without much of what there was", () => {
		expect(
			update({
				found: { "profiles with an AP": 0, "units of Orks": 30 },
				lacking: { weapons: 64 },
			}),
		).toEqual([
			"There are 0 profiles with an AP, down from 3600.",
			"There are 30 units of Orks, down from 56.",
			"64 of 1000 units have no weapons, up from 8.",
		]);
	});

	test("isn't right without an army, however small it is", () => {
		const before = { found: { "units of Titans": 4 }, lacking: {} };
		const lose = (left: number) =>
			findLosses({ found: { "units of Titans": left }, lacking: {} }, before);
		expect(lose(2)).toEqual([]);
		expect(lose(0)).toEqual(["There are 0 units of Titans, down from 4."]);
		expect(findLosses({ found: {}, lacking: {} }, before)).toEqual(lose(0));
	});
});
