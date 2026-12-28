/** Saves the units and the targets of the tests where the app looks for them, see playwright.config.ts. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { CATALOGUE } from "./catalogue";
import { TARGETS } from "./targets";

const [unitsFile, targetsFile] = process.argv.slice(2);
if (!unitsFile || !targetsFile) {
	throw new Error("It needs a file for the units and one for the targets.");
}
for (const [file, data] of [
	[unitsFile, CATALOGUE],
	[targetsFile, TARGETS],
] as const) {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify(data));
}
