import { describe, expect, it } from "@jest/globals";
import { arrangeUnits, describeSharedList, previewList } from "../preview";
import type { ReadUnit } from "../types";

function describeUnits(
	units: Partial<ReadUnit>[],
	about = ["Space Marines", "Gladius Task Force"],
): string {
	return describeSharedList({
		about,
		units: units.map((unit) => ({ name: "Rhino", items: [], ...unit })),
	});
}

describe("the preview of a link to a list", () => {
	it("names the army, its detachments and the units", () => {
		expect(
			describeUnits([
				{ name: "Intercessor Squad", group: 2 },
				{},
				{ name: "Captain", group: 2 },
				{ name: "Captain" },
				{},
			]),
		).toBe(
			"Space Marines · Gladius Task Force · 4 units: Intercessor Squad + Captain, 2× Rhino, Captain",
		);
	});

	it("does without an army that isn't known", () => {
		expect(describeUnits([{}], [])).toBe("1 unit: Rhino");
	});

	it("is cut off before it's longer than apps show", () => {
		const units = Array.from({ length: 60 }, (_, index) => ({
			name: `Unit number ${index}`,
		}));
		const text = describeUnits(units);

		expect(text.length).toBeLessThanOrEqual(300);
		expect(text).toMatch(/^Space Marines .* 60 units: Unit number 0, .*…$/);
	});
});

/** The lines of each column, with "×2" after units that there are two of. */
function arrange(...units: Partial<ReadUnit>[]): string[][] {
	const list = {
		about: [],
		units: units.map((unit) => ({ name: "Rhino", items: [], ...unit })),
	};
	return arrangeUnits(previewList(list).units).map((lines) =>
		lines.map(({ text, kind, count }) =>
			[kind === "attached" && "+", text, count && `×${count}`]
				.filter(Boolean)
				.join(" "),
		),
	);
}

/** Units that aren't the same, each with as many characters as given. */
function createUnits(...characters: number[]): ReadUnit[] {
	return characters.flatMap((count, group) => [
		{ name: `Squad ${group}`, items: [], group },
		...Array.from({ length: count }, (_, index) => ({
			name: `Captain ${group}${"abc"[index]}`,
			items: [],
			group,
		})),
	]);
}

describe("the picture of a link to a list", () => {
	it("has up to five units in one column, next to their characters", () => {
		expect(
			arrange({}, ...createUnits(1, 0, 0), {}, { name: "Captain" }),
		).toEqual([
			["Rhino ×2", "Squad 0 + Captain 0a", "Squad 1", "Squad 2", "Captain"],
		]);
	});

	it("has more units in two columns, above their characters", () => {
		expect(arrange(...createUnits(1, 0, 2, 0, 1), {}, {})).toEqual([
			[
				"Squad 0",
				"+ Captain 0a",
				"Squad 1",
				"Squad 2",
				"+ Captain 2a",
				"+ Captain 2b",
			],
			["Squad 3", "Squad 4", "+ Captain 4a", "Rhino ×2"],
		]);
	});

	it("has columns of about the same height, without parting a unit from its characters", () => {
		const odd = arrange(...createUnits(0, 0, 0, 0, 0, 0, 0));
		const columns = arrange(...createUnits(0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1));

		expect(odd.map(({ length }) => length)).toEqual([4, 3]);
		expect(columns.map(({ length }) => length)).toEqual([6, 7]);
		expect(columns[1]?.slice(0, 2)).toEqual(["Squad 6", "+ Captain 6a"]);
	});

	it("has characters next to their units if there's no room below them", () => {
		// One more line than there's room for.
		const [first, second] = arrange(...createUnits(1, 1, 1, 1, 1, 1, 1, 0));

		expect(first).toEqual(
			[0, 1, 2, 3].map((unit) => `Squad ${unit} + Captain ${unit}a`),
		);
		expect(second).toHaveLength(4);
	});

	it("says how many units it has no room for", () => {
		const full = arrange(...createUnits(1, ...Array(13).fill(0)));
		const over = arrange(...createUnits(...Array(15).fill(0)), {}, {});

		expect(full.map((lines) => lines.at(-1))).toEqual(["Squad 6", "Squad 13"]);
		expect(over.map(({ length }) => length)).toEqual([7, 7]);
		expect(over[1]?.slice(-2)).toEqual(["Squad 12", "…and 4 more"]);
	});
});
