import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Target } from "./types";

/**
 * The file with what the pages show, which isn't part of the repository: a workflow makes it every week, and each build
 * of the app downloads it. The tests in a browser have one of their own.
 */
export const TARGETS_FILE = process.env.TARGETS_FILE ?? "best-units.json";

/** Reads the targets by the slugs of their pages. There are none without the file. */
export function readTargets(): Record<string, Target> {
	// Next.js would deploy the file next to the pages that are built from it, which nobody needs.
	const file = join(/* turbopackIgnore: true */ process.cwd(), TARGETS_FILE);
	return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** The target as it was before if only its date is different, so that the date says when something last changed. */
export function keepDate(target: Target, before?: Target): Target {
	const isSame =
		before !== undefined &&
		JSON.stringify({ ...target, updated: before.updated }) ===
			JSON.stringify(before);
	return isSame ? before : target;
}
