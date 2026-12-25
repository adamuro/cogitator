import { describe, expect, it } from "@jest/globals";
import { createSquad } from "@/battle/tests/fixtures";
import { ImportError, readFile, readPasted, toStoredList } from "../import";
import { readYellowscribe, toYellowscribeNames } from "../yellowscribe";

/** A list that Yellowscribe keeps, with the rules text that comes with it, which isn't passed on. */
const ARMY = {
	edition: "11e",
	xml: "<roster>…</roster>",
	baseScript: "-- a script for Tabletop Simulator",
	order: ["squad"],
	armyData: {
		squad: {
			name: "Squad",
			factionKeywords: ["Faction"],
			keywords: ["Infantry"],
			abilities: {
				Oath: { name: "Oath", desc: "The rules text of the ability." },
			},
			models: {
				models: {
					a1: {
						name: "Trooper",
						number: 5,
						weapons: [
							{
								name: "Rifle",
								number: 1,
								range: '24"',
								abilities: "Rapid Fire 1",
							},
						],
						abilities: ["Oath"],
					},
				},
				totalNumberOfModels: 5,
			},
		},
	},
};

const catalogue = {
	units: [createSquad({ name: "Squad" })],
	detachments: [],
};

describe("pasted lists", () => {
	it("are read", async () => {
		const list = await readPasted("Squad (80 points)\n• 5x Trooper");

		expect(list.units.map(({ name }) => name)).toEqual(["Squad"]);
	});

	it("can be codes of Yellowscribe", async () => {
		const asked: string[] = [];
		const list = await readPasted(" 1a2b3c4d ", async (code) => {
			asked.push(code);
			return toYellowscribeNames(ARMY);
		});

		expect(asked).toEqual(["1a2b3c4d"]);
		expect(list.units).toEqual([
			{
				name: "Squad",
				size: 5,
				items: [
					{ name: "Trooper", count: 5, items: [{ name: "Rifle", count: 5 }] },
				],
				abilities: ["Oath"],
			},
		]);
	});

	it("are refused if they aren't lists", async () => {
		await expect(readPasted("Hello there")).rejects.toThrow(ImportError);
		await expect(readPasted("{ not json")).rejects.toThrow(
			"This isn't a list that Cogitator can read.",
		);
	});
});

describe("files of lists", () => {
	it("are read", async () => {
		const file = new Blob(["Squad (80 points)\n• 5x Trooper"]);

		expect((await readFile(file)).units).toHaveLength(1);
	});

	it("are refused if they're far larger than a list", async () => {
		const file = new Blob([
			"Squad (80 points)\n• 5x Trooper\n",
			new Uint8Array(20_000_000),
		]);

		await expect(readFile(file)).rejects.toThrow(
			"This isn't a list that Cogitator can read.",
		);
	});
});

describe("lists of Yellowscribe", () => {
	it("are passed on without their rules text", () => {
		const names = toYellowscribeNames(ARMY);

		expect(JSON.stringify(names)).not.toMatch(
			/rules text|Rapid Fire|script|roster/,
		);
		expect(readYellowscribe(names)).toEqual(readYellowscribe(ARMY));
	});
});

describe("stored lists", () => {
	it("say what the list is called, its army and how many units it has", () => {
		const stored = toStoredList(
			{ name: "Night Watch", about: [], units: [{ name: "Squad", items: [] }] },
			catalogue,
			new Date("2026-12-22T10:00:00Z"),
		);

		expect(stored).toMatchObject({
			importedAt: "2026-12-22T10:00:00.000Z",
			name: "Night Watch",
			army: "Faction",
			size: 1,
		});
		expect(stored.id).toMatch(/^[\da-f]{16}$/);
	});

	it("need units that are in the catalogue", () => {
		expect(() =>
			toStoredList(
				{ about: [], units: [{ name: "Ork Boyz", items: [] }] },
				catalogue,
			),
		).toThrow("None of the units of this list are in Cogitator.");
	});
});
