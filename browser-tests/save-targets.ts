/** Saves the targets of the tests where the build of the app looks for them, see playwright.config.ts. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { TARGETS } from "./targets";

const file = process.argv[2];
if (!file) throw new Error("It needs a file to save them in.");
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(TARGETS));
