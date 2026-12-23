/**
 * Links the lines of CHANGELOG.md that don't have links yet to the commits that wrote them. A line goes in with the
 * change that it describes, and a commit can't name itself, so this finds each one with git blame. Run it with
 * `npm run changelog` once the lines are committed, and commit what it changes.
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { addCommitLinks, parseChangelog } from "@/lib/changelog";
import { SITE_REPOSITORY } from "@/lib/site";

const FILE = "CHANGELOG.md";
/** What git blame names the commit of a line that isn't committed yet. */
const UNCOMMITTED = /^0+$/;

function git(...args: string[]): string {
	return execFileSync("git", args, { encoding: "utf8" }).trim();
}

const markdown = await readFile(FILE, "utf8");
const links = new Map<number, string[]>();
let waiting = 0;

for (const section of parseChangelog(markdown).sections) {
	for (const entry of section.entries) {
		if (entry.commits.length > 0) continue;

		const line = `${entry.line},${entry.line}`;
		const commit = git("blame", "--porcelain", "-L", line, "--", FILE).split(
			" ",
		)[0];
		if (!commit || UNCOMMITTED.test(commit)) {
			console.log(`Not committed yet: ${entry.text}`);
			waiting++;
			continue;
		}
		const [hash = "", date, title] = git(
			"show",
			"--no-patch",
			"--abbrev=7",
			"--date=short",
			"--format=%h%x00%ad%x00%s",
			commit,
		).split("\0");
		links.set(entry.line, [hash]);
		console.log(`${hash} ${title}\n  ${entry.text}`);
		// The commit should be from the day of the heading, unless the line was changed later.
		if (section.date && date !== section.date) {
			console.warn(`  Its commit is from ${date}, not ${section.date}.`);
		}
	}
}

if (links.size > 0) {
	const url = (hash: string) => `${SITE_REPOSITORY}/commit/${hash}`;
	await writeFile(FILE, addCommitLinks(markdown, links, url));
}
console.log(
	`Linked ${links.size} ${links.size === 1 ? "line" : "lines"}` +
		(waiting > 0 ? `, and ${waiting} more once they're committed.` : "."),
);
