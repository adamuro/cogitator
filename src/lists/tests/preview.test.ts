import { describe, expect, it } from "@jest/globals";
import { describeSharedList } from "../preview";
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
