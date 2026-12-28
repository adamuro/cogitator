import { describe, expect, it } from "@jest/globals";
import { formatFixed } from "../number";

describe("formatFixed", () => {
	it("writes numbers with commas between the thousands", () => {
		expect(formatFixed(7)).toBe("7");
		expect(formatFixed(1234)).toBe("1,234");
		expect(formatFixed(1234567)).toBe("1,234,567");
		expect(formatFixed(3, 1)).toBe("3.0");
		expect(formatFixed(1234.56, 1)).toBe("1,234.6");
	});

	it("writes and rounds them like browsers do", () => {
		const numbers = [0, 1e-9, 1000, 999.5, 1e6];
		for (let step = 1; step < 2500; step++) {
			// Halfway between two numbers, and anywhere between them.
			numbers.push(step / 20, step / 2, (step * step) / 700);
		}
		for (const digits of [0, 1]) {
			const options = {
				minimumFractionDigits: digits,
				maximumFractionDigits: digits,
			};
			for (const number of numbers) {
				expect(formatFixed(number, digits)).toBe(
					number.toLocaleString("en-GB", options),
				);
			}
		}
	});
});
