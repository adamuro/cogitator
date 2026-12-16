import { describe, expect, it } from "@jest/globals";
import { findChanges, hashRules, readRules } from "../core-rules";

const COVER =
	'<h3 id="Cover" style="display:flex">Benefit of Cover <span class="h_number">13.08</span></h3>Worsen the <b>BS</b> by 1.';
const HIDDEN =
	'<h3 id="Hidden">Hidden <span class="h_number">13.09</span></h3>It can’t be seen.';
const CHAPTER =
	'<h2 id="Core-Abilities" class="outline_header">Core Abilities <div class="h_number_red">24</div></h2><p class="legend">These are common.</p>';

function createAnswer(question: string, answer: string): string {
	return `<div class="faq BreakInsideAvoid"><table><tr class="faq_Q_line"><td class="faq_Q">Q:</td><td><i>${question}</i></td></tr><tr><td class="faq_A">A:</td><td><div>${answer}</div></td></tr></table></div>`;
}

function createAnswers(...answers: string[]): string {
	return `<div class="faqErrataSpoiler"><div class="faqErrataHead"><h3>FAQ / Errata</h3><div class="btnFaqErrataToggle"><div class="faqErrataEye"></div><span class="FaqErrataToggleText">Show</span></div></div><div class="faqErrataSpoilerBody"><div class="faqErrataSecH">FAQ</div>${answers.join("\n")}</div></div>`;
}

function createAbility(name: string, number: string, text: string): string {
	return `<div class="abWrap"><div class="abNameWrap"><div class="abName">${name}<span class="h_number">${number}</span></div><div class="abIcon"></div></div><p class="ShowFluff abLegend">They're everywhere.</p>${text}</div><br>`;
}

const read = (...pages: string[]) => readRules(pages, ["13.08", "24"]);
const ANSWER = createAnswer("Does it work?", "Yes.");
const STEALTH = createAbility("STEALTH", "24.33", "It has <b>cover</b>.");
const RULES = COVER + HIDDEN + CHAPTER + createAnswers(ANSWER) + STEALTH;

describe("the core rules", () => {
	it("are read by their numbers, without what the simulation doesn't follow", () => {
		expect(read(RULES)).toEqual([
			{ title: "13.08 Benefit of Cover", parts: ["Worsen the BS by 1."] },
			{
				title: "24 Core Abilities",
				parts: ["These are common.", "Q: Does it work? A: Yes."],
			},
			{ title: "24.33 STEALTH", parts: ["It has cover."] },
		]);
	});

	it("have their corrections apart", () => {
		const errata =
			'<div class="errata_H">24.33 Stealth</div><div class="errata">Change to: It has <b>no</b> cover.</div>';
		const [, chapter] = read(COVER + CHAPTER + createAnswers(errata));

		expect(chapter?.parts).toEqual([
			"These are common.",
			"24.33 Stealth Change to: It has no cover.",
		]);
	});

	it("leave out scripts, tooltips and the next chapter", () => {
		const script = `<script>var tip = '<div class="tooltip_templates">';</script>`;
		const tooltips = `<div class="tooltip_templates"><span>${STEALTH}</span></div>`;
		const next = '<h2 id="Muster">Muster Armies</h2>Pick an army.';

		expect(read(script + RULES + next + tooltips)).toEqual(read(RULES));
	});

	it("include the results that are drawn as dice", () => {
		const [cover] = read(
			RULES.replace("by 1", 'on a <div class="cruD5"></div> <b>+</b>'),
		);

		expect(cover?.parts).toEqual(["Worsen the BS on a 5 +."]);
	});

	it("can be on several pages", () => {
		const step =
			'<h3>2. Duplicates <span class="h_number">24.02</span></h3>They don\'t add up.';
		const again = createAbility("STEALTH", "24.33", "See cover.");

		expect(read(RULES, step + again).slice(2)).toEqual([
			{ title: "24.02 Duplicates", parts: ["They don't add up."] },
			{ title: "24.33 STEALTH", parts: ["It has cover.", "See cover."] },
		]);
	});

	it("can't be read once their numbers aren't found", () => {
		expect(() => read(CHAPTER)).toThrow("Found no rules with the number 13.08");
		// "24" isn't the start of "240".
		expect(() =>
			read(`${COVER}<h2>Other <span class="h_number">240</span></h2>`),
		).toThrow("24.");
	});
});

describe("changes of the core rules", () => {
	const known = hashRules(read(RULES));
	const find = (page: string) => findChanges(read(page), known);

	it("are only in their words", () => {
		expect(find(RULES)).toEqual([]);
		expect(
			find(
				RULES.replace(
					"It has <b>cover</b>.",
					"<ul><li>It has cover;</li></ul>",
				),
			),
		).toEqual([]);
	});

	it("show the new text", () => {
		expect(find(RULES.replace("by 1", "by 2"))).toEqual([
			{ title: "13.08 Benefit of Cover", parts: ["Worsen the BS by 2."] },
		]);
	});

	it("only show the answers that are new", () => {
		const added = createAnswer("Always?", "No.");

		// An answer can be there twice, and a new one doesn't have to be the last one.
		expect(find(RULES.replace(ANSWER, added + ANSWER + ANSWER))).toEqual([
			{ title: "24 Core Abilities", parts: ["Q: Always? A: No."] },
		]);
	});

	it("can be sections that are new, or anything that's gone", () => {
		const melta = createAbility("[MELTA 2]", "24.25", "It melts.");

		expect(find(RULES.replace(STEALTH, melta).replace(ANSWER, ""))).toEqual([
			{ title: "24 Core Abilities", parts: [] },
			{ title: "24.25 [MELTA 2]", parts: ["It melts."] },
			{ title: "24.33 STEALTH", parts: [] },
		]);
	});
});
