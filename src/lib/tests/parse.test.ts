import { describe, expect, it } from "@jest/globals";
import { parseNumber, parseRoll } from "../parse";

describe("numbers that players type", () => {
	it("accepts numbers within the limits", () => {
		expect(parseNumber("4", 1)).toBe(4);
		expect(parseNumber(" 99 ", 0, 99)).toBe(99);
		expect(parseNumber("-2", 0)).toBe(2);
	});

	it("refuses everything else", () => {
		expect(parseNumber("0", 1)).toBeNull();
		expect(parseNumber("100", 0, 99)).toBeNull();
		expect(parseNumber("1000", 0)).toBeNull();
		expect(parseNumber("2.5", 0)).toBeNull();
		expect(parseNumber("", 0)).toBeNull();
		expect(parseNumber("abc", 0)).toBeNull();
	});

	it("reads rolls, and no roll at all", () => {
		expect(parseRoll("3+")).toBe(3);
		expect(parseRoll("4")).toBe(4);
		expect(parseRoll("–")).toBeUndefined();
		expect(parseRoll("1+")).toBeNull();
		expect(parseRoll("7+")).toBeNull();
	});
});
