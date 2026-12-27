import { describe, expect, test } from "@jest/globals";
import { keepDate } from "../file";
import { createBestUnit, createTarget } from "./fixtures";

const target = createTarget({
	units: [
		createBestUnit({ names: ["Boyz", "Warboss"], needed: 120 }),
		createBestUnit({ names: ["Nobz"], needed: 150 }),
	],
});

describe("the date of a target", () => {
	const today = { ...target, updated: "2026-01-12" };

	test("stays while nothing else changes", () => {
		expect(keepDate(today, target)).toEqual(target);
	});

	test("is that of the last change", () => {
		const changed = { ...today, points: target.points + 5 };
		expect(keepDate(changed, target)).toEqual(changed);
		expect(keepDate(today, { ...target, units: [] })).toEqual(today);
	});

	test("is that of today for a new target", () => {
		expect(keepDate(today)).toEqual(today);
	});
});
