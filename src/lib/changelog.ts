/*
 * Reads CHANGELOG.md, which the What's new page shows and `npm run changelog` links to the commits. It only reads the
 * Markdown that the file uses: a heading for each day, a line for each change that ends with links to its commits, and
 * the targets of those links at the end of the file.
 */

/** A link to the commits that made a change, such as [66a8d20], or [14 commits][first-version] for several. */
export interface CommitLink {
	label: string;
	/** The name of its target at the end of the file. */
	reference: string;
}

/** A line of the changelog. */
export interface ChangelogEntry {
	/** Where the line is in the file, counted from 1. */
	line: number;
	/** What changed, in Markdown, without the links to its commits. */
	text: string;
	/** Empty until the links are added, after the change is committed. */
	commits: CommitLink[];
}

export interface ChangelogSection {
	/** As written: a day, such as 2026-12-23, or a span of time in words. */
	heading: string;
	/** The day as YYYY-MM-DD, if the heading is one. */
	date?: string;
	entries: ChangelogEntry[];
}

export interface Changelog {
	sections: ChangelogSection[];
	/** The targets of the links at the end of the file, by their names. */
	references: Map<string, string>;
}

/** Part of the text of a change. */
export type Inline =
	| { type: "text"; text: string }
	| { type: "code"; text: string }
	| { type: "strong"; text: string }
	| { type: "link"; text: string; href: string };

/** How the lines that only those who work on the app notice start. The What's new page leaves them out. */
const FOR_DEVELOPERS = "For developers:";

const HEADING = /^## (.+?)\s*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ENTRY = /^- (.+?)\s*$/;
const REFERENCE = /^\[([^\]]+)\]:\s*(\S+)\s*$/;
/** The links to the commits at the end of a line, such as " ([37c0d17], [5ad0b8f])". */
const COMMITS =
	/\s*\((\[[^\]]+\](?:\[[^\]]+\])?(?:,\s*\[[^\]]+\](?:\[[^\]]+\])?)*)\)$/;
const LINK = /\[([^\]]+)\](?:\[([^\]]+)\])?/g;
const INLINE =
	/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|\[([^\]]+)\]\[([^\]]+)\]/g;

export function parseChangelog(markdown: string): Changelog {
	const sections: ChangelogSection[] = [];
	const references = new Map<string, string>();

	markdown.split("\n").forEach((text, index) => {
		const heading = HEADING.exec(text)?.[1];
		if (heading) {
			sections.push({
				heading,
				date: DAY.test(heading) ? heading : undefined,
				entries: [],
			});
			return;
		}
		const reference = REFERENCE.exec(text);
		if (reference?.[1] && reference[2]) {
			references.set(reference[1], reference[2]);
			return;
		}
		const entry = ENTRY.exec(text)?.[1];
		const section = sections.at(-1);
		if (entry && section) section.entries.push(readEntry(entry, index + 1));
	});
	return { sections, references };
}

/** Whether players notice the change, rather than only those who work on the app. */
export function isForPlayers({ text }: ChangelogEntry): boolean {
	return !text.startsWith(FOR_DEVELOPERS);
}

function readEntry(line: string, number: number): ChangelogEntry {
	const commits = COMMITS.exec(line);
	if (!commits?.[1]) return { line: number, text: line, commits: [] };
	return {
		line: number,
		text: line.slice(0, commits.index),
		commits: [...commits[1].matchAll(LINK)].map(([, label = "", name]) => ({
			label,
			reference: name ?? label,
		})),
	};
}

/**
 * Adds links to commits to lines of the changelog, by their numbers, and their targets to the end of the file. The
 * targets are listed in the order of their links, newest first, as the lines are.
 */
export function addCommitLinks(
	markdown: string,
	links: ReadonlyMap<number, readonly string[]>,
	commitUrl: (hash: string) => string,
): string {
	const lines = markdown.split("\n");
	for (const [number, hashes] of links) {
		const line = lines[number - 1];
		if (line === undefined || hashes.length === 0) continue;
		const labels = hashes.map((hash) => `[${hash}]`).join(", ");
		lines[number - 1] = `${line.trimEnd()} (${labels})`;
	}

	const body = lines.filter((line) => !REFERENCE.test(line));
	const { sections, references } = parseChangelog(lines.join("\n"));
	const targets = new Map<string, string>();
	for (const { entries } of sections) {
		for (const { commits } of entries) {
			for (const { reference } of commits) {
				targets.set(
					reference,
					references.get(reference) ?? commitUrl(reference),
				);
			}
		}
	}
	// Targets that no line links to any more stay, after the others.
	for (const [name, url] of references)
		if (!targets.has(name)) targets.set(name, url);

	while (body.at(-1) === "") body.pop();
	const list = [...targets].map(([name, url]) => `[${name}]: ${url}`);
	if (list.length > 0) body.push("", ...list);
	return `${body.join("\n")}\n`;
}

/** Splits the text of a change into the code, bold text and links that it has, if any. */
export function parseInline(
	text: string,
	references: ReadonlyMap<string, string>,
): Inline[] {
	const parts: Inline[] = [];
	let end = 0;
	const addText = (part: string) => {
		const last = parts.at(-1);
		if (last?.type === "text") last.text += part;
		else if (part) parts.push({ type: "text", text: part });
	};

	for (const match of text.matchAll(INLINE)) {
		addText(text.slice(end, match.index));
		end = match.index + match[0].length;
		const [whole, code, strong, label, href, name, reference] = match;
		const target = reference ? references.get(reference) : href;
		if (code) parts.push({ type: "code", text: code });
		else if (strong) parts.push({ type: "strong", text: strong });
		else if (target)
			parts.push({ type: "link", text: label ?? name ?? "", href: target });
		// A link without a target stays as it was written.
		else addText(whole);
	}
	addText(text.slice(end));
	return parts;
}
