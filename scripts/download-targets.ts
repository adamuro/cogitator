/**
 * Downloads the latest numbers of the pages with the best units, which the "Best units" workflow attaches to a release
 * on GitHub. Run it with `npm run download-targets`. Before the workflow has run for the first time, there are none, and
 * the app is built without those pages.
 */
import { writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { SITE_REPOSITORY } from "@/lib/site";
import { TARGETS_FILE } from "@/targets/file";
import { downloadFile } from "./download";

const RELEASE = `${SITE_REPOSITORY}/releases/tag/best-units`;
const FILE = `${SITE_REPOSITORY}/releases/download/best-units/best-units.json.gz`;

const file = await downloadFile(FILE);
if (file) {
	const targets = gunzipSync(file).toString();
	const { length } = Object.keys(JSON.parse(targets));
	await writeFile(TARGETS_FILE, targets);
	console.log(`Saved the best units against ${length} targets.`);
} else if (await downloadFile(RELEASE)) {
	// GitHub deletes the last file before it takes a new one, so none is left if that goes wrong. A deployment then fails,
	// and the site keeps the pages that it has.
	throw new Error(
		`${RELEASE} has no file. Start the "Best units" workflow again.`,
	);
} else {
	console.warn("Nobody has worked out the best units against any target yet.");
}
