import { describe, expect, it } from "@jest/globals";
import {
	countMistakes,
	getTolerance,
	simplify,
	toSingular,
	toSound,
} from "../spelling";

it("leaves only letters and numbers of a text, without accents", () => {
	expect(simplify("  Brôkhyr Iron-master’s  C'tan!  ")).toBe(
		"brokhyr iron masters ctan",
	);
});

it.each([
	["hellblasters", "hellblaster"],
	["canonesses", "canoness"],
	["fexes", "fex"],
	["boss", "boss"],
	["dcs", "dcs"],
])("reads %s in the singular as %s", (word, singular) => {
	expect(toSingular(word)).toBe(singular);
});

it.each([
	["commandos", "kommandos"],
	["comissar", "commissar"],
	["berserkers", "berzerkers"],
	["hearthkin", "hearthkyn"],
	["armor", "armour"],
	["demon", "daemon"],
	["tankbusters", "tankbustas"],
	["gazghkull", "ghazghkull"],
	["shield", "sheild"],
	["chaos", "kaos"],
	["phoenix", "fenix"],
])("hears no difference between %s and %s", (word, other) => {
	expect(toSound(word)).toBe(toSound(other));
});

describe("mistakes", () => {
	it.each([
		["trukk", "trukk", 0],
		["trkk", "trukk", 1],
		["trruukk", "trukk", 2],
		["trakk", "trukk", 1],
		["turkk", "trukk", 1],
		["trukc", "trukker", 1],
		["druk", "trukk", 2],
	])("has %s, if %s is meant: %i", (typed, meant, mistakes) => {
		expect(countMistakes(typed, meant, 2)).toBe(mistakes);
	});

	it("are more than the limit in words that have nothing in common", () => {
		expect(countMistakes("captain", "boyz", 2)).toBeGreaterThan(2);
		expect(countMistakes("boyz", "captain", 1)).toBeGreaterThan(1);
	});

	it.each([
		["kan", 0],
		["nobz", 1],
		["kommis", 1],
		["captain", 2],
	])("are allowed in %s: %i", (word, tolerance) => {
		expect(getTolerance(word)).toBe(tolerance);
	});
});
