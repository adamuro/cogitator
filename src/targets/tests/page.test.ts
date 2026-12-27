import { describe, expect, test } from "@jest/globals";
import {
	describePage,
	getArmyId,
	getBestOfAll,
	getTargetPath,
	getUnitsOf,
	groupTargets,
} from "../page";
import type { BestUnit } from "../types";
import { createBestUnit, createTarget } from "./fixtures";

const getNames = (units: BestUnit[]) => units.map(({ names }) => names[0]);

describe("the pages of the targets", () => {
	test("have addresses that end with their slugs", () => {
		expect(getTargetPath("the-silent-king")).toBe(
			"/best-units-against/the-silent-king",
		);
	});

	test("are listed by army, in the order of their names", () => {
		const trolls = createTarget();
		const giants = createTarget({ name: "Giants" });
		const elves = createTarget({ name: "Elves", army: "Elves" });
		const targets = new Map([
			["trolls", trolls],
			["elves", elves],
			["giants", giants],
		]);
		expect(groupTargets(targets)).toEqual([
			{ army: "Elves", targets: [["elves", elves]] },
			{
				army: "Trolls",
				targets: [
					["giants", giants],
					["trolls", trolls],
				],
			},
		]);
	});

	test("link to the place of an army in that list", () => {
		expect(getArmyId("T'au Empire")).toBe("tau-empire");
		expect(getArmyId("Emperor's Children")).toBe("emperors-children");
		expect(getArmyId("Orks")).toBe("orks");
	});
});

describe("the units on the page of a target", () => {
	const target = createTarget({
		phrase: "a Troll",
		units: [
			createBestUnit({ names: ["Archers"], needed: 160 }),
			createBestUnit({ names: ["Catapult"], needed: 90 }),
			createBestUnit({
				names: ["Knights", "Duke"],
				type: "melee",
				needed: 80,
			}),
			createBestUnit({ army: "Orcs", names: ["Catapult"], needed: 85 }),
			createBestUnit({ army: "Orcs", names: ["Slings"], needed: 300 }),
			createBestUnit({ army: "Dwarfs", names: ["Cannon"], needed: 70 }),
		],
	});

	test("are those of an army for a type of attack, in the order of the file", () => {
		expect(getNames(getUnitsOf(target, "Elves", "ranged"))).toEqual([
			"Archers",
			"Catapult",
		]);
		expect(getNames(getUnitsOf(target, "Elves", "melee"))).toEqual(["Knights"]);
		expect(getUnitsOf(target, "Orcs", "melee")).toEqual([]);
	});

	test("have the best of all armies, each name once with the army that's best with it", () => {
		const best = getBestOfAll(target, "ranged");
		expect(getNames(best)).toEqual(["Cannon", "Catapult", "Archers", "Slings"]);
		expect(best[1]?.army).toBe("Orcs");
	});

	test("have six of all armies at most", () => {
		const units = Array.from({ length: 9 }, (_, index) =>
			createBestUnit({ names: [`Unit ${index}`], needed: 100 - index }),
		);
		const best = getBestOfAll(createTarget({ units }), "ranged");
		expect(getNames(best)).toEqual([
			"Unit 8",
			"Unit 7",
			"Unit 6",
			"Unit 5",
			"Unit 4",
			"Unit 3",
		]);
	});

	test("are what search engines show", () => {
		expect(describePage(target)).toBe(
			"How to kill a Troll: the units of every army that do it with the fewest points. The best at shooting: Cannon, Catapult, Archers. At fighting: Knights + Duke.",
		);
	});
});
