import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";
import {
	addCommitLinks,
	isForPlayers,
	parseChangelog,
	parseInline,
} from "../changelog";

const URL = "https://github.com/example/app/commit";
const commitUrl = (hash: string) => `${URL}/${hash}`;

const SAMPLE = `# Changelog

What changed, newest first.

## 2026-12-23

- Import army lists. ([37c0d17], [5ad0b8f])
- This changelog.

## Before

- The first version. ([3 commits][first])

[37c0d17]: ${URL}/37c0d17
[5ad0b8f]: ${URL}/5ad0b8f
[first]: https://github.com/example/app/commits/abc1234
`;

describe("the changelog", () => {
	it("has a section for each heading, with the day if it's one", () => {
		const { sections } = parseChangelog(SAMPLE);
		expect(sections.map(({ heading, date }) => [heading, date])).toEqual([
			["2026-12-23", "2026-12-23"],
			["Before", undefined],
		]);
	});

	it("reads each change with its line and the links to its commits", () => {
		const [day, before] = parseChangelog(SAMPLE).sections;
		expect(day?.entries).toEqual([
			{
				line: 7,
				text: "Import army lists.",
				commits: [
					{ label: "37c0d17", reference: "37c0d17" },
					{ label: "5ad0b8f", reference: "5ad0b8f" },
				],
			},
			{ line: 8, text: "This changelog.", commits: [] },
		]);
		expect(before?.entries[0]?.commits).toEqual([
			{ label: "3 commits", reference: "first" },
		]);
	});

	it("keeps brackets that aren't links to commits in the text", () => {
		const changelog = parseChangelog(
			"## 2026-12-23\n\n- Links (to [the page][docs]) and [notes].\n",
		);
		expect(changelog.sections[0]?.entries[0]).toMatchObject({
			text: "Links (to [the page][docs]) and [notes].",
			commits: [],
		});
	});

	it("tells the changes that players notice from those for developers", () => {
		const { sections } = parseChangelog(
			"## 2026-12-23\n\n- A page for players.\n- For developers: CI runs Biome. ([ade0f3c])\n",
		);
		expect(sections[0]?.entries.map(isForPlayers)).toEqual([true, false]);
	});

	it("reads the targets of the links", () => {
		const { references } = parseChangelog(SAMPLE);
		expect(references.get("5ad0b8f")).toBe(`${URL}/5ad0b8f`);
		expect(references.get("first")).toBe(
			"https://github.com/example/app/commits/abc1234",
		);
	});
});

describe("links to commits", () => {
	it("are added to the lines, with their targets in the order of the lines", () => {
		const linked = addCommitLinks(
			SAMPLE,
			new Map([[8, ["ade0f3c"]]]),
			commitUrl,
		);
		expect(linked).toBe(
			SAMPLE.replace(
				"- This changelog.",
				"- This changelog. ([ade0f3c])",
			).replace(`[first]:`, `[ade0f3c]: ${URL}/ade0f3c\n[first]:`),
		);
		expect(parseChangelog(linked).sections[0]?.entries[1]?.commits).toEqual([
			{ label: "ade0f3c", reference: "ade0f3c" },
		]);
	});

	it("leave a changelog that has them all as it was", () => {
		expect(addCommitLinks(SAMPLE, new Map(), commitUrl)).toBe(SAMPLE);
	});

	it("keep the targets that no line links to any more, at the end", () => {
		const without = SAMPLE.replace(" ([37c0d17], [5ad0b8f])", "");
		expect(addCommitLinks(without, new Map(), commitUrl)).toBe(
			without.replace(
				`[37c0d17]: ${URL}/37c0d17\n[5ad0b8f]: ${URL}/5ad0b8f\n[first]: https://github.com/example/app/commits/abc1234`,
				`[first]: https://github.com/example/app/commits/abc1234\n[37c0d17]: ${URL}/37c0d17\n[5ad0b8f]: ${URL}/5ad0b8f`,
			),
		);
	});

	it("start the list of targets if there's none yet", () => {
		const markdown = "# Changelog\n\n## 2026-12-23\n\n- A change.\n";
		expect(
			addCommitLinks(markdown, new Map([[5, ["ade0f3c"]]]), commitUrl),
		).toBe(`# Changelog

## 2026-12-23

- A change. ([ade0f3c])

[ade0f3c]: ${URL}/ade0f3c
`);
	});
});

describe("the text of a change", () => {
	const references = new Map([["docs", "https://example.com/docs"]]);

	it("stays plain text without Markdown", () => {
		expect(parseInline('Units such as "Boyz + Warboss".', references)).toEqual([
			{ type: "text", text: 'Units such as "Boyz + Warboss".' },
		]);
	});

	it("has code, bold text and links", () => {
		expect(
			parseInline(
				"Run `npm test`, **always**, see [the guide](https://example.com) and [the docs][docs].",
				references,
			),
		).toEqual([
			{ type: "text", text: "Run " },
			{ type: "code", text: "npm test" },
			{ type: "text", text: ", " },
			{ type: "strong", text: "always" },
			{ type: "text", text: ", see " },
			{ type: "link", text: "the guide", href: "https://example.com" },
			{ type: "text", text: " and " },
			{ type: "link", text: "the docs", href: "https://example.com/docs" },
			{ type: "text", text: "." },
		]);
	});

	it("keeps a link without a target as it was written", () => {
		expect(parseInline("See [the notes][missing].", references)).toEqual([
			{ type: "text", text: "See [the notes][missing]." },
		]);
	});
});

describe("CHANGELOG.md", () => {
	const markdown = readFileSync(
		join(__dirname, "../../../CHANGELOG.md"),
		"utf8",
	);
	const { sections, references } = parseChangelog(markdown);

	it("has a section for each day, newest first", () => {
		const days = sections.flatMap(({ date }) => (date ? [date] : []));
		expect(days.length).toBeGreaterThan(10);
		expect(days).toEqual([...days].sort().reverse());
		expect(new Set(days).size).toBe(days.length);
		// Only the first version, from before the days, has a span of time.
		expect(sections.filter(({ date }) => !date)).toHaveLength(1);
		expect(sections.at(-1)?.date).toBeUndefined();
	});

	it("has a change on each line of its sections", () => {
		const lines = markdown.split("\n");
		const start = lines.findIndex((line) => line.startsWith("## "));
		const unread = lines
			.slice(start)
			.filter(
				(line) =>
					line !== "" &&
					!line.startsWith("## ") &&
					!line.startsWith("- ") &&
					!/^\[[^\]]+\]: \S+$/.test(line),
			);
		expect(unread).toEqual([]);
		expect(sections.every(({ entries }) => entries.length > 0)).toBe(true);
	});

	it("has a target for every link, and a link for every target", () => {
		const linked = sections.flatMap(({ entries }) =>
			entries.flatMap(({ commits }) => commits.map((link) => link.reference)),
		);
		expect(linked.filter((name) => !references.has(name))).toEqual([]);
		expect(
			[...references.keys()].filter((name) => !linked.includes(name)),
		).toEqual([]);
		for (const name of linked) {
			if (/^[0-9a-f]{7,40}$/.test(name)) {
				expect(references.get(name)).toBe(
					`https://github.com/adamuro/cogitator/commit/${name}`,
				);
			}
		}
	});

	it("is what adding no links gives back", () => {
		expect(addCommitLinks(markdown, new Map(), commitUrl)).toBe(markdown);
	});
});
