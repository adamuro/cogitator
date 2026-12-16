import { createHash } from "node:crypto";
import { toPlainText, writeDice } from "./text";

/** A numbered section of the core rules or of their appendix. */
export interface RulesSection {
	/** Its number and its name, such as "24.18 [IGNORES COVER]". */
	title: string;
	/** Its text, and then each answer to a question about it and each correction. */
	parts: string[];
}

/** A section that isn't what it was. */
export interface RulesChange {
	title: string;
	/** What's new or different in it. Empty if something is only gone from it. */
	parts: string[];
}

/**
 * The rules that the simulation was last checked against: the hash of each part of a section, by its title. Their text
 * isn't kept, because it belongs to Games Workshop.
 */
export type KnownRules = Record<string, string>;

/** The rules that are written into the simulation: chapters and sections, each with everything below it. */
const FOLLOWED = [
	"01.05", // Dice
	"02.02", // Profiles and modifiers
	"02.04", // Weapons
	"02.05", // Keywords
	"04", // Making attacks
	"05", // Attack sequence
	"06.02", // Mortal wounds
	"06.03", // Hazard rolls
	"10", // Shooting phase
	"13.08", // Benefit of cover
	"15.08", // Fire Overwatch
	"15.09", // Snap shooting
	"17.03", // Shooting at engaged Monsters and Vehicles
	"19", // Attached units
	"22.03", // Psychic abilities
	"22.05", // Plunging Fire
	"23.03", // Shooting with and at Aircraft
	"24", // Core abilities
];

/** The name and number of a section, such as "Benefit of Cover 13.08", in a heading or above a core ability. */
const TITLE =
	/<(?:h[1-6]|div)\b[^>]*>((?:(?!<\/?(?:h[1-6]|div)\b).)*?)<(?:span|div) class="h_number[^"]*">\s*(\d[\d.]*)/gs;
/** A heading without a number that isn't part of the section above it, such as that of the next chapter. */
const NEXT_CHAPTER = /<h2\b|<h\d\b[^>]* class="outline_header"/;
/** An answer to a question, or a correction. */
const ADDITION =
	/<div class="faq\b[^"]*">.*?<\/table><\/div>|<div class="errata_H">.*?<\/div>\s*<div class="errata">.*?<\/div>/gs;
/** The headings above those, and the flavour text. */
const DECORATION =
	/<div class="faqErrataHead">\s*<h\d\b[^>]*>.*?<\/h\d>|<span class="FaqErrataToggleText">.*?<\/span>|<div class="faqErrataSecH">.*?<\/div>|<p class="[^"]*ShowFluff[^"]*">.*?<\/p>/gs;

/**
 * Reads the sections that the simulation follows from the pages of the rules, in the order of their numbers.
 * @param followed The numbers of the chapters and sections that it follows.
 */
export function readRules(
	pages: string[],
	followed: string[] = FOLLOWED,
): RulesSection[] {
	const sections = new Map<string, RulesSection>();
	for (const page of pages) {
		const html = getRules(page);
		const titles = [...html.matchAll(TITLE)];
		for (const [index, match] of titles.entries()) {
			const [start, name = "", number = ""] = match;
			if (!followed.some((rule) => isBelow(number, rule))) continue;

			// Steps have a number of their own, as in "2. Wound Roll".
			const title = `${number} ${toPlainText(name).replace(/^\d+\. /, "")}`;
			const [body = ""] = html
				.slice(match.index + start.length, titles[index + 1]?.index)
				.split(NEXT_CHAPTER);
			const parts = splitParts(body);
			// Some sections are on both pages, or twice on one of them.
			const section = sections.get(title);
			if (section) section.parts.push(...parts);
			else sections.set(title, { title, parts });
		}
	}

	const result = [...sections.values()].sort((a, b) =>
		a.title < b.title ? -1 : 1,
	);
	const missing = followed.filter(
		(rule) => !result.some(({ title }) => isBelow(title, rule)),
	);
	if (missing.length > 0) {
		throw new Error(`Found no rules with the number ${missing.join(", ")}.`);
	}
	return result;
}

/** Returns what to remember of the rules, once the simulation follows them. */
export function hashRules(sections: RulesSection[]): KnownRules {
	return Object.fromEntries(
		sections.map(({ title, parts }) => [title, parts.map(hash).join(" ")]),
	);
}

/** Finds the sections that are new, different or gone. */
export function findChanges(
	sections: RulesSection[],
	known: KnownRules,
): RulesChange[] {
	const changed = sections.flatMap(({ title, parts }) => {
		const before = (known[title] ?? "").split(" ").filter(Boolean);
		const now = new Set(parts.map(hash));
		const added = parts.filter((part) => !before.includes(hash(part)));
		return added.length > 0 || before.some((part) => !now.has(part))
			? { title, parts: added }
			: [];
	});
	const titles = new Set(sections.map(({ title }) => title));
	const gone = Object.keys(known)
		.filter((title) => !titles.has(title))
		.map((title) => ({ title, parts: [] }));
	return [...changed, ...gone];
}

/** The rules of a page, without its scripts and the copies of some sections that it shows as tooltips. */
function getRules(page: string): string {
	const html = page.replace(/<(script|style)\b.*?<\/\1>/gs, "");
	const end = html.indexOf('<div class="tooltip_templates">');
	return end === -1 ? html : html.slice(0, end);
}

/** Whether a number, or a title that starts with one, is the same as another one or below it. */
function isBelow(number: string, rule: string): boolean {
	return (
		number.startsWith(rule) && /^(?:$|[. ])/.test(number.slice(rule.length))
	);
}

function splitParts(html: string): string[] {
	const additions: string[] = [];
	const own = html.replace(DECORATION, " ").replace(ADDITION, (addition) => {
		additions.push(addition);
		return " ";
	});
	return [own, ...additions]
		.map((part) => toPlainText(writeDice(part)))
		.filter(Boolean);
}

/** The layout of a rule, its punctuation and its capitals don't change it. */
function hash(text: string): string {
	const words = text.toLowerCase().replace(/[^\p{Letter}\p{Number}+-]/gu, "");
	return createHash("sha256").update(words).digest("hex").slice(0, 8);
}
