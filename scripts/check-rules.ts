/**
 * Lists what has changed in the core rules on Wahapedia since the simulation was last checked against them, because
 * they're written into its code. Run it with `npm run check-rules`, which fails if there's anything. Once the simulation
 * follows the new rules, run `npm run check-rules -- --update` to remember them.
 */
import { readFile, writeFile } from "node:fs/promises";
import {
	findChanges,
	hashRules,
	type KnownRules,
	readRules,
} from "@/catalogue/import/core-rules";
import { download } from "./download";

const RULES_URL = "https://wahapedia.ru/wh40k11ed/the-rules";
const PAGES = ["core-rules", "rules-appendix"];
const KNOWN_FILE = "scripts/core-rules.json";

const pages: string[] = [];
for (const page of PAGES) pages.push(await download(`${RULES_URL}/${page}/`));
const rules = readRules(pages);
const known: KnownRules = JSON.parse(await readFile(KNOWN_FILE, "utf8"));

// The workflow shows this as Markdown.
const changes = findChanges(rules, known);
for (const { title, parts } of changes) {
	console.log(`- **${title}**`);
	for (const part of parts) console.log(`  - ${part}`);
	if (parts.length === 0) console.log("  - Some or all of its text is gone.");
}

if (changes.length === 0) {
	console.log(
		`The ${rules.length} sections that the simulation follows haven't changed.`,
	);
} else if (process.argv.includes("--update")) {
	const hashes = JSON.stringify(hashRules(rules), null, "\t");
	await writeFile(KNOWN_FILE, `${hashes}\n`);
	console.log(`\nSaved ${rules.length} sections to ${KNOWN_FILE}.`);
} else {
	console.log(
		"\nThese core rules have changed. Once src/simulation follows them, run `npm run check-rules -- --update`.",
	);
	process.exitCode = 1;
}
