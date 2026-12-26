import { readFileSync } from "node:fs";
import { describe, expect, test } from "@jest/globals";
import { getReportLink } from "../report";

const FORMS = "https://github.com/adamuro/cogitator/issues/new/choose";

describe("The link that reports a bug", () => {
	test("leads to the forms on GitHub", () => {
		expect(getReportLink()).toBe(FORMS);
	});

	test("fills in the link to the fight on show", () => {
		const link = new URL(getReportLink("q1YqU7IyMDAw-_"));
		expect(link.origin + link.pathname).toBe(FORMS);
		expect([...link.searchParams]).toEqual([
			["link", "https://www.cogitator.pro/fight/q1YqU7IyMDAw-_"],
		]);
	});

	test("leaves out a fight that's too long for an address", () => {
		expect(getReportLink("a".repeat(7000))).toContain("?link=");
		expect(getReportLink("a".repeat(9000))).toBe(FORMS);
	});

	test.each(["1-rule.yml", "2-bug.yml"])(
		"fills in a field that %s has",
		(form) => {
			const text = readFileSync(`.github/ISSUE_TEMPLATE/${form}`, "utf8");
			expect(text).toMatch(/- type: input\n\s+id: link\n/);
		},
	);
});
