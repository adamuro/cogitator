import { expect, test } from "@jest/globals";
import { assignColors, getColor } from "../colors";

test("weapons keep their colour when others come and go", () => {
	const all = assignColors([], ["rifle", "plasma", "melta"]);
	const fewer = assignColors(all, ["melta", "rifle"]);

	expect(getColor(fewer, "melta")).toBe(getColor(all, "melta"));
	expect(getColor(fewer, "rifle")).toBe(getColor(all, "rifle"));
	expect(
		getColor(assignColors(fewer, ["melta", "rifle", "grav"]), "grav"),
	).toBe(getColor(all, "plasma"));
});

test("colours are never used twice", () => {
	const weapons = Array.from({ length: 10 }, (_, index) => `weapon-${index}`);
	const colors = weapons.map((id) => getColor(assignColors([], weapons), id));

	expect(new Set(colors.slice(0, 8)).size).toBe(8);
	expect(colors.slice(8)).toEqual([
		"var(--weapon-other)",
		"var(--weapon-other)",
	]);
});
