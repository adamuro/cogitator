import { describe, expect, test } from "@jest/globals";
import { isSharedFight } from "@/battle/share";
import { TARGETS } from "../list";
import { getUnitsOf } from "../page";
import { TARGET_PAGES } from "../read";

describe("the list of targets", () => {
	test("has each address and each datasheet once", () => {
		const slugs = TARGETS.map(({ slug }) => slug);
		expect(new Set(slugs).size).toBe(slugs.length);
		expect(new Set(TARGETS.map(({ id }) => id)).size).toBe(TARGETS.length);
		for (const slug of slugs) expect(slug).toMatch(/^[a-z]+(-[a-z]+)*$/);
	});
});

// The numbers aren't part of the repository, so there's only something to check where their file is. The workflow that
// works them out checks them before the app gets them.
describe("the numbers of a page", () => {
	const listed = new Map(TARGETS.map(({ slug, id }) => [slug, id]));
	for (const [slug, target] of TARGET_PAGES) {
		test(`are complete: ${slug}`, () => {
			expect(target.id).toBe(listed.get(slug));
			const armies = target.armies.map(({ name }) => name);
			expect(new Set(armies).size).toBe(armies.length);
			expect(armies.length).toBeGreaterThan(20);
			expect(target.points).toBeGreaterThan(0);
			expect(target.models.length).toBeGreaterThan(0);
			expect(target.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);

			for (const unit of target.units) {
				expect(armies).toContain(unit.army);
				expect(unit.names.length).toBeGreaterThan(0);
				expect(unit.weapons.length).toBeGreaterThan(0);
				expect(unit.needed).toBeGreaterThan(0);
				expect(unit.needed).toBeLessThanOrEqual(5 * unit.points);
				expect(isSharedFight(unit.fight)).toBe(true);
				expect(unit.fight.u[1]).toEqual([target.id]);
			}
			for (const army of armies) {
				for (const type of ["ranged", "melee"] as const) {
					const needed = getUnitsOf(target, army, type).map(
						(unit) => unit.needed,
					);
					expect(needed.length).toBeLessThanOrEqual(5);
					expect(needed).toEqual([...needed].sort((a, b) => a - b));
				}
			}
		});
	}
});
