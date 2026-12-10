/**
 * Downloads the Wahapedia data export and turns it into the list of units used by the app, and the details that
 * only their full profiles show. Run it with `npm run update-units`.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildCatalogue } from "@/catalogue/import";
import { importDetails } from "@/catalogue/import/details";
import { parseTable, TABLES, type Tables } from "@/catalogue/import/tables";
import { normaliseName, toPlainText } from "@/catalogue/import/text";
import {
	type FactionWargear,
	findUndescribedWargear,
	readFactionWargear,
} from "@/catalogue/import/wargear";

const EXPORT_URL = "https://wahapedia.ru/wh40k11ed";
const OUTPUT_FILE = "public/units.json";
const DETAILS_FILE = "public/details.json";

async function download(url: string) {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`Could not download ${url}: ${response.status}`);
	}
	return response.text();
}

const tables = {} as Tables;
for (const name of TABLES) {
	tables[name] = parseTable(await download(`${EXPORT_URL}/${name}.csv`));
}

// The export leaves out wargear that a faction describes once for all of its units, such as the drones of
// the T'au Empire, so it's read from the faction's page.
const wargear: FactionWargear[] = [];
for (const [faction, names] of findUndescribedWargear(tables)) {
	const row = tables.Factions.find(({ id }) => id === faction);
	if (!row?.link) continue;

	let page: string;
	try {
		page = await download(row.link);
	} catch (error) {
		console.warn(`${String(error)}. Its wargear is left out.`);
		continue;
	}
	const found = readFactionWargear(page, faction).filter(({ name }) =>
		names.includes(normaliseName(name)),
	);
	wargear.push(...found);
	if (found.length > 0) {
		const list = found.map(({ name }) => name.toLowerCase()).join(", ");
		console.log(`Read ${list} from ${toPlainText(row.name ?? "")}.`);
	}
}

const catalogue = buildCatalogue(tables, wargear);
if (catalogue.units.length === 0) throw new Error("The export has no units.");

await mkdir(dirname(OUTPUT_FILE), { recursive: true });
await writeFile(OUTPUT_FILE, JSON.stringify(catalogue));
console.log(
	`Saved ${catalogue.units.length} units from ${catalogue.updated} to ${OUTPUT_FILE}.`,
);

const details = importDetails(tables, catalogue.units);
await writeFile(DETAILS_FILE, JSON.stringify(details));
console.log(`Saved their abilities and weapon choices to ${DETAILS_FILE}.`);
