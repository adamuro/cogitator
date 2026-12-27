import { readTargets } from "./file";
import type { Target } from "./types";

/** Every target that has a page, by its slug. The pages are made while the app is built, so the file is only read then. */
export const TARGET_PAGES: ReadonlyMap<string, Target> = new Map(
	Object.entries(readTargets()),
);
