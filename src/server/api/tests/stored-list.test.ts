import { describe, expect, test } from "@jest/globals";
import { MAX_LIST_NAME_LENGTH, type StoredList } from "@/lists/stored";
import { listName, storedList } from "../stored-list";

const list: Required<StoredList> = {
	id: "0123456789abcdef",
	importedAt: "2026-12-24T10:00:00.000Z",
	name: "Gladius Task Force",
	army: "Space Marines",
	size: 2,
	list: {
		name: "Tuesday night",
		about: ["Space Marines", "Gladius Task Force"],
		units: [
			{
				name: "Captain",
				points: 80,
				size: 1,
				items: [
					{
						name: "Captain",
						count: 1,
						items: [{ name: "Master-crafted power weapon", count: 1 }],
					},
				],
				enhancement: "Artificer Armour",
				abilities: ["Warlord"],
				group: 1,
			},
			{
				name: "Intercessor Squad",
				items: [{ name: "Bolt rifle", count: 5, alias: "Bolt rifle" }],
				group: 1,
			},
		],
	},
};

describe("An army list that a player keeps in their account", () => {
	test("is kept as it is, with everything that it has", () => {
		expect(storedList.parse(list)).toEqual(list);
	});

	test("can do without what lists don't always say", () => {
		const { army: _army, ...withoutArmy } = list;
		const bare = {
			...withoutArmy,
			list: { about: [], units: [{ name: "Captain", items: [] }] },
		};

		expect(storedList.parse(bare)).toEqual(bare);
	});

	test("leaves out what lists don't have", () => {
		expect(storedList.parse({ ...list, colour: "blue" })).toEqual(list);
	});

	test("is refused if it isn't a list, or is too big", () => {
		const isAccepted = (value: unknown) => storedList.safeParse(value).success;

		expect(isAccepted({ ...list, id: "../lists" })).toBe(false);
		expect(isAccepted({ ...list, importedAt: "Tuesday" })).toBe(false);
		expect(isAccepted({ ...list, list: { about: [] } })).toBe(false);
		expect(
			isAccepted({
				...list,
				list: {
					about: [],
					units: Array.from({ length: 1000 }, (_, index) => ({
						name: `Unit ${index} ${"x".repeat(200)}`,
						items: [],
					})),
				},
			}),
		).toBe(false);
	});
});

describe("A name that a player gives a list", () => {
	test("is kept without the spaces around it", () => {
		expect(listName.parse("  Tuesday night ")).toBe("Tuesday night");
	});

	test("is refused if it has nothing in it, or is too long", () => {
		const isAccepted = (value: unknown) => listName.safeParse(value).success;

		expect(isAccepted("   ")).toBe(false);
		expect(isAccepted("x".repeat(MAX_LIST_NAME_LENGTH))).toBe(true);
		expect(isAccepted("x".repeat(MAX_LIST_NAME_LENGTH + 1))).toBe(false);
	});
});
