/**
 * Downloads the Wahapedia data export and turns it into the list of units used by the app, and the details that
 * only their full profiles show. Run it with `npm run update-units`. It fails without saving anything if much of the
 * data is missing or can't be read. If the game really has that much less now, run `npm run update-units -- --accept`.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildCatalogue } from "@/catalogue/import";
import {
	type Counts,
	checkTable,
	countData,
	findLosses,
} from "@/catalogue/import/check";
import { importDetails } from "@/catalogue/import/details";
import {
	parseTable,
	TABLES,
	type TableName,
	type Tables,
} from "@/catalogue/import/tables";
import { normaliseName, toPlainText } from "@/catalogue/import/text";
import {
	type FactionWargear,
	findUndescribedWargear,
	readFactionWargear,
} from "@/catalogue/import/wargear";
import { download } from "./download";

const EXPORT_URL = "https://wahapedia.ru/wh40k11ed";
const OUTPUT_FILE = "public/units.json";
const DETAILS_FILE = "public/details.json";
/** How much data there was when somebody last looked at it. */
const COUNTS_FILE = "scripts/unit-counts.json";

/** Stops before anything is saved if there's a problem, so that a deployment fails and the site stays as it is. */
function stopFor(problems: string[], advice: string) {
	if (problems.length === 0) return;
	console.error("Nothing is saved, because the data doesn't look right:\n");
	for (const problem of problems) console.error(`- ${problem}`);
	console.error(`\n${advice}`);
	process.exit(1);
}

const tables = {} as Tables;
const problems: string[] = [];
for (const name of Object.keys(TABLES) as TableName[]) {
	const table = parseTable(await download(`${EXPORT_URL}/${name}.csv`));
	problems.push(...checkTable(name, table));
	Object.assign(tables, { [name]: table.rows });
}
stopFor(
	problems,
	"If Wahapedia has changed its export, src/catalogue/import has to follow.",
);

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
		// Most of these pages have none. If this one had some, there's less of it than before.
		console.warn(String(error));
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
const details = importDetails(tables, catalogue.units);
const counts = countData({ tables, wargear, catalogue, details });
if (process.argv.includes("--accept")) {
	await writeFile(COUNTS_FILE, `${JSON.stringify(counts, null, "\t")}\n`);
	console.log(`Saved how much data there is to ${COUNTS_FILE}.`);
} else {
	const before: Counts = JSON.parse(await readFile(COUNTS_FILE, "utf8"));
	stopFor(
		findLosses(counts, before),
		`If the game really has that much less now, run \`npm run update-units -- --accept\` and commit ${COUNTS_FILE}.`,
	);
}

await mkdir(dirname(OUTPUT_FILE), { recursive: true });
await writeFile(OUTPUT_FILE, JSON.stringify(catalogue));
console.log(
	`Saved ${catalogue.units.length} units from ${catalogue.updated} to ${OUTPUT_FILE}.`,
);
await writeFile(DETAILS_FILE, JSON.stringify(details));
console.log(`Saved the names of their abilities to ${DETAILS_FILE}.`);
