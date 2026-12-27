/**
 * Works out the best units against each target that has a page, and saves them in the file that the pages are built from.
 * Run it with `npm run update-targets` after `npm run update-units`, or for some of them only, by the ends of their
 * addresses: `npm run update-targets -- boyz mortarion`. All of them take about an hour.
 */
import { writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import type { Catalogue } from "@/catalogue/types";
import { describeTarget } from "@/targets/best-units";
import { keepDate, readTargets, TARGETS_FILE } from "@/targets/file";
import { TARGETS, type TargetChoice } from "@/targets/list";
import type { Target } from "@/targets/types";

const UNITS_FILE = "public/units.json";

async function readUnits() {
	const catalogue: Catalogue = JSON.parse(await readFile(UNITS_FILE, "utf8"));
	return catalogue.units;
}

/** Works out the targets that the main thread asks for, one after the other. */
async function answer() {
	const units = await readUnits();
	const today = new Date().toISOString().slice(0, 10);
	parentPort?.on("message", (choice: TargetChoice) => {
		parentPort?.postMessage(describeTarget(choice, units, today));
	});
}

/** Shares the targets between as many threads as the computer has processors. */
async function update(wanted: string[]) {
	const units = new Set((await readUnits()).map(({ id }) => id));
	const known = TARGETS.filter(({ id }) => units.has(id));
	for (const { slug } of TARGETS.filter(({ id }) => !units.has(id))) {
		console.warn(`${slug} is gone from the unit data, and so is its page.`);
	}
	const waiting = known.filter(
		({ slug }) => wanted.length === 0 || wanted.includes(slug),
	);
	for (const slug of wanted) {
		if (waiting.some((choice) => choice.slug === slug)) continue;
		console.warn(`There's no target called ${slug}.`);
	}

	const targets = readTargets();
	/** Saves a target at once, so that it's there even if the others are stopped. */
	const save = (slug: string, target: Target) => {
		const before = targets[slug];
		const after = keepDate(target, before);
		targets[slug] = after;
		const listed = known.map((choice) => [choice.slug, targets[choice.slug]]);
		writeFileSync(TARGETS_FILE, JSON.stringify(Object.fromEntries(listed)));
		return after === before ? "the same" : before ? "changed" : "new";
	};
	const total = waiting.length;
	let done = 0;
	const work = () =>
		new Promise<void>((resolve, reject) => {
			const thread = new Worker(new URL(import.meta.url));
			const next = () => {
				const choice = waiting.shift();
				if (!choice) {
					thread.terminate();
					return resolve();
				}
				thread.once("message", (target: Target) => {
					const change = save(choice.slug, target);
					console.log(`${++done} of ${total}: ${choice.slug}, ${change}`);
					next();
				});
				thread.postMessage(choice);
			};
			thread.once("error", reject);
			next();
		});
	await Promise.all(
		Array.from({ length: Math.min(availableParallelism(), total) }, work),
	);
}

if (isMainThread) await update(process.argv.slice(2));
else await answer();
