/**
 * Downloads the Wahapedia data export and turns it into the list of units used by the app.
 * Run it with `npm run update-units`.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildCatalogue } from "@/catalogue/import";
import { parseTable, TABLES, type Tables } from "@/catalogue/import/tables";

const EXPORT_URL = "https://wahapedia.ru/wh40k11ed";
const OUTPUT_FILE = "public/units.json";

async function downloadTable(name: string) {
	const response = await fetch(`${EXPORT_URL}/${name}.csv`);
	if (!response.ok) {
		throw new Error(`Could not download ${name}: ${response.status}`);
	}
	return parseTable(await response.text());
}

const tables = {} as Tables;
for (const name of TABLES) tables[name] = await downloadTable(name);

const catalogue = buildCatalogue(tables);
if (catalogue.units.length === 0) throw new Error("The export has no units.");

await mkdir(dirname(OUTPUT_FILE), { recursive: true });
await writeFile(OUTPUT_FILE, JSON.stringify(catalogue));
console.log(
	`Saved ${catalogue.units.length} units from ${catalogue.updated} to ${OUTPUT_FILE}.`,
);
