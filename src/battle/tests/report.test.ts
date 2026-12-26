import { readFileSync } from "node:fs";
import { describe, expect, test } from "@jest/globals";
import { getFailureLink, getReportLink } from "../report";

const NEW_ISSUE = "https://github.com/adamuro/cogitator/issues/new";
const FORMS = `${NEW_ISSUE}/choose`;

/** The names of the fields that a form has. */
function readFields(form: string): string[] {
	const text = readFileSync(`.github/ISSUE_TEMPLATE/${form}`, "utf8");
	return [...text.matchAll(/^ {4}id: (\w+)$/gm)].map(([, id]) => id as string);
}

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
			expect(readFields(form)).toContain("link");
		},
	);
});

/** An error the way that a browser makes it, with where in the code it happened. */
function fail(message: string, stack: string) {
	return Object.assign(new TypeError(message), { stack });
}

describe("The link that reports that the app failed", () => {
	const CHUNK = "https://www.cogitator.pro/_next/static/chunks/0idsqi.js";
	const MESSAGE = "Cannot read properties of undefined (reading 'map')";
	const error = fail(
		MESSAGE,
		`TypeError: ${MESSAGE}\n    at eS (${CHUNK}:1:63345)\n    at ${CHUNK}:1:67505`,
	);
	const read = (link: string) =>
		Object.fromEntries(new URL(link).searchParams.entries());

	test("opens the form for bugs, with what went wrong and the link to the fight", () => {
		const link = getFailureLink(error, "q1YqU7IyMDAw-_");
		expect(link).toMatch(`${NEW_ISSUE}?`);
		expect(read(link)).toEqual({
			template: "2-bug.yml",
			title: `Crash: TypeError: ${MESSAGE}`,
			what: `\`\`\`\nTypeError: ${MESSAGE}\n    at eS (${CHUNK}:1:63345)\n    at ${CHUNK}:1:67505\n\`\`\``,
			link: "https://www.cogitator.pro/fight/q1YqU7IyMDAw-_",
		});
	});

	test("only fills in fields that the form has", () => {
		const { template, title, ...fields } = read(getFailureLink(error, "q1Yq"));
		expect(readFields(template as string)).toEqual(
			expect.arrayContaining(Object.keys(fields)),
		);
	});

	test("says where it happened in Safari and Firefox too, which leave the message out there", () => {
		const { what } = read(
			getFailureLink(
				fail("undefined is not an object", `eS@${CHUNK}:1:63\n@${CHUNK}:1:67`),
			),
		);
		expect(what).toBe(
			`\`\`\`\nTypeError: undefined is not an object\neS@${CHUNK}:1:63\n@${CHUNK}:1:67\n\`\`\``,
		);
	});

	test("cuts a long error short", () => {
		const calls = Array.from({ length: 50 }, (_, i) => `f${i}@${CHUNK}:1:${i}`);
		const { title, what } = read(
			getFailureLink(fail("x".repeat(9000), calls.join("\n"))),
		);
		expect(title).toHaveLength(100);
		expect(what?.split("\n")).toHaveLength(8);
		expect(what?.length).toBeLessThan(1000);
	});

	test("keeps what went wrong if there's no room for the fight", () => {
		const { what, link } = read(getFailureLink(error, "a".repeat(9000)));
		expect(what).toContain(MESSAGE);
		expect(link).toBeUndefined();
	});

	test("takes whatever else was thrown", () => {
		expect(read(getFailureLink("no units")).what).toBe("```\nno units\n```");
	});
});
