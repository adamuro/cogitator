import { describe, expect, it } from "@jest/globals";
import { createSquad } from "@/battle/tests/fixtures";
import { storedList } from "@/server/api/stored-list";
import {
	findSame,
	ImportError,
	importPasted,
	openLink,
	readFile,
	readPasted,
	toStoredList,
} from "../import";
import { matchList } from "../match";
import { getListPath, shareList } from "../share";
import type { StoredList } from "../stored";
import type { ReadList } from "../types";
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
		expect(stored.id).toMatch(/^[\da-z]{8}$/);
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

/** A list in the words of a list builder, rather than those of the catalogue. */
const READ: ReadList = {
	name: "My first army",
	about: ["Faction", "Strike Force (2,000 points)"],
	units: [
		{
			name: "Squad",
			points: 80,
			items: [
				{
					name: "Trooper",
					count: 5,
					items: [
						{ name: "Rifles", count: 5 },
						{ name: "Vexilla", count: 1 },
					],
				},
			],
		},
	],
};
/** The full profiles, which know that the wargear of the list changes no fight. */
const details = {
	updated: "2026-12-29",
	units: {
		squad: {
			abilities: [{ name: "Vexilla", kind: "wargear" as const }],
			factionKeywords: [],
		},
	},
};
/** The code of a link to a list. */
function share(stored: StoredList): string {
	const list = matchList(stored.list, catalogue, details);
	return shareList(stored, list, catalogue);
}

const own = toStoredList(READ, catalogue);
const code = share(own);

describe("links to lists", () => {
	it("open as the same list, with the name that it was shared with", () => {
		const opened = openLink(share({ ...own, name: "My army" }), catalogue);

		expect(opened).toMatchObject({
			id: own.id,
			name: "My army",
			army: "Faction",
			size: 1,
		});
		expect(matchList(opened.list, catalogue).units[0]?.problems).toEqual([]);
	});

	it("always have an id that the account takes", () => {
		for (const id of [own.id, "", "no id", "a".repeat(65)]) {
			const opened = openLink(share({ ...own, id }), catalogue);
			expect(storedList.parse(opened)).toEqual(opened);
		}
	});

	it("can be pasted", async () => {
		const link = `https://www.cogitator.pro${getListPath(code)}`;

		expect(await importPasted(` ${link}\n`, catalogue)).toMatchObject({
			name: "My first army",
			size: 1,
		});
		await expect(importPasted(link.slice(0, -1), catalogue)).rejects.toThrow(
			ImportError,
		);
	});

	it("leave everything else that players paste to the readers of lists", async () => {
		const pasted = "Squad (80 points)\n• 5x Trooper";

		expect(await importPasted(pasted, catalogue)).toMatchObject({ size: 1 });
		for (const text of ["https://www.cogitator.pro/fight/abc", "Hello"]) {
			await expect(importPasted(text, catalogue)).rejects.toThrow(
				"This isn't a list that Cogitator can read.",
			);
		}
	});
});

describe("a list that the player has already", () => {
	const find = (list: StoredList, lists: StoredList[]) =>
		findSame(list, lists, catalogue, details);
	const linked = openLink(code, catalogue);
	/** The list of a link that someone else shared, who imported it too. */
	const theirs = openLink(share({ ...own, id: "theirs" }), catalogue);
	const renamed = { ...own, name: "My second army" };
	/** Other lists with as many units of the same army. */
	const others = [
		toStoredList({ ...READ, name: "Another army" }, catalogue),
		toStoredList(
			{ ...READ, units: [{ name: "Squad", size: 6, items: [] }] },
			catalogue,
		),
	];

	it("is found when a link to it opens, whatever it's called in either place", () => {
		const shared = openLink(share({ ...own, name: "Old name" }), catalogue);

		for (const kept of [own, renamed]) {
			expect(find(linked, [...others, kept])).toBe(kept);
			expect(find(shared, [...others, kept])).toBe(kept);
		}
	});

	it("is found when it's imported again, also from someone else's link", () => {
		for (const list of [toStoredList(READ, catalogue), theirs]) {
			expect(find(list, [...others, own])).toBe(own);
		}
	});

	it("is found under its new name, and under the one that it came with", () => {
		const sameName = { ...theirs, name: renamed.name };

		expect(find(sameName, [...others, renamed])).toBe(renamed);
		expect(find(theirs, [...others, renamed])).toBe(renamed);
	});

	it("is another one if its units or its name are", () => {
		expect(find(linked, others)).toBeUndefined();
		expect(find({ ...theirs, name: "Old name" }, [own])).toBeUndefined();
	});

	it("is the player's own one rather than the one of a link", () => {
		const again = toStoredList(READ, catalogue);

		expect(find(again, [theirs, own])).toBe(own);
		expect(find(again, [theirs])).toBe(theirs);
	});
});
