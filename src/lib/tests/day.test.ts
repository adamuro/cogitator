import { describe, expect, it } from "@jest/globals";
import { formatDay } from "../day";

describe("formatDay", () => {
	it("writes days with the names of their months", () => {
		expect(formatDay("2026-12-23")).toBe("23 December 2026");
		expect(formatDay("2027-01-05")).toBe("5 January 2027");
	});

	it("writes every month like browsers do", () => {
		for (let month = 1; month <= 12; month++) {
			const day = `2026-${String(month).padStart(2, "0")}-10`;
			const written = new Date(day).toLocaleDateString("en-GB", {
				dateStyle: "long",
				timeZone: "UTC",
			});
			expect(formatDay(day)).toBe(written);
		}
	});
});
