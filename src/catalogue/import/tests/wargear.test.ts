import { describe, expect, test } from "@jest/globals";
import { readFactionWargear } from "../wargear";
import { DRONES } from "./fixtures";

describe("wargear on a faction's page", () => {
	test("has its rules without its story, and its weapons", () => {
		expect(readFactionWargear(DRONES, "TAU")).toEqual([
			{
				faction: "TAU",
				name: "Gun drone",
				description: "The bearer is equipped with the following ranged weapon:",
				weapons: [
					{
						name: "Twin pulse carbine",
						description: "assault, twin-linked",
						type: "Ranged",
						range: '20"',
						A: "2",
						BS_WS: "5+",
						S: "5",
						AP: "0",
						D: "1",
					},
				],
			},
			{
				faction: "TAU",
				name: "Shield drone",
				description: "Add 1 to the bearer's Wounds characteristic.",
				weapons: [],
			},
		]);
	});

	test("isn't on pages without any", () => {
		expect(readFactionWargear("<h2>Army Rules</h2><p>Text</p>", "SM")).toEqual(
			[],
		);
	});
});
