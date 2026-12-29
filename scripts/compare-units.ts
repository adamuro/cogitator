/**
 * Lists the rules that changed between two versions of the unit data, because Wahapedia can reword one so that the import
 * doesn't understand it any more. Run it with `npm run compare-units -- before.json`, where before.json is a copy of
 * public/units.json from before an update or a change of the import. A second file takes the place of public/units.json.
 * It fails if a rule does less than before.
 */
import { readFile } from "node:fs/promises";
import { describeAbility } from "@/battle/describe";
import { compareRules, type RuleChange } from "@/catalogue/import/compare";
import type { Catalogue, UnitAbility } from "@/catalogue/types";

const UNITS_FILE = "public/units.json";

async function readCatalogue(file: string): Promise<Catalogue> {
	return JSON.parse(await readFile(file, "utf8"));
}

/** What a rule does, and what it's limited to if it isn't simply for all of its unit. */
function describe(abilities: UnitAbility[]): string {
	const effects = new Map<string, string[]>();
	for (const ability of abilities) {
		const limits = [
			ability.keywords && `for ${ability.keywords.join(" or ")}`,
			ability.excluded && `not for ${ability.excluded.join(" or ")}`,
			ability.single && "only for its own model",
			ability.leading && "while leading",
			ability.optional && "if switched on",
		]
			.filter(Boolean)
			.join(", ");
		effects.set(limits, [
			...(effects.get(limits) ?? []),
			describeAbility(ability),
		]);
	}
	return [...effects]
		.map(([limits, all]) => {
			const list = [...new Set(all)].join(", ");
			return limits ? `${list} (${limits})` : list;
		})
		.join(", ");
}

/** @param missing What it means that the rule isn't counted any more. */
function listChanges(changes: RuleChange[], missing: string): string[] {
	return changes.map(({ owner, name, before, after }) => {
		const was = before ? describe(before) : "new";
		const is = after ? describe(after) : missing;
		const change =
			was === is
				? `${was}, but not in the same way`
				: [was, is].filter(Boolean).join(" → ");
		return `- **${owner}**, ${name}: ${change}`;
	});
}

const [before, after = UNITS_FILE] = process.argv.slice(2);
if (!before) {
	console.error(
		"Say what to compare with, as in `npm run compare-units -- before.json`.",
	);
	process.exit(1);
}
const { lost, changed, uncounted } = compareRules(
	await readCatalogue(before),
	await readCatalogue(after),
);

// The workflow shows this as Markdown.
const parts = [
	{
		title: "Rules that do less than before",
		text: "Unless the game has changed them, the import has to learn their new wording.\n\n",
		lines: listChanges(lost, "not counted"),
	},
	{ title: "Rules that have changed", lines: listChanges(changed, "gone") },
	{
		title: "New rules that aren't counted",
		lines: uncounted.map(({ owner, name }) => `- **${owner}**, ${name}`),
	},
].filter(({ lines }) => lines.length > 0);
for (const { title, text = "", lines } of parts) {
	console.log(`### ${title}\n\n${text}${lines.join("\n")}\n`);
}
if (parts.length === 0) console.log("The rules of the units haven't changed.");
if (lost.length > 0) process.exitCode = 1;
