import { describe, expect, it } from "@jest/globals";
import {
	MAX_LIST_NAME_LENGTH,
	MAX_LISTS,
	mergeLists,
	parseStoredLists,
	renameList,
	type StoredList,
} from "../stored";

function createStored(
	id: string,
	name = "Intercessor Squad",
	importedAt = "2026-12-22T10:00:00.000Z",
): StoredList {
	return {
		id,
		importedAt,
		name: `List ${id}`,
		army: "Space Marines",
		size: 1,
		list: {
			about: ["Space Marines"],
			units: [{ name, points: 80, items: [{ name: "Intercessor", count: 5 }] }],
		},
	};
}

const ids = (lists: StoredList[]) => lists.map(({ id }) => id);

describe("imported lists", () => {
	it("come first", () => {
		const lists = mergeLists(
			[createStored("a", "Captain")],
			[createStored("b")],
		);

		expect(ids(lists)).toEqual(["b", "a"]);
	});

	it("are kept once when they're imported again", () => {
		const lists = mergeLists(
			[createStored("a", "Captain"), createStored("b")],
			[createStored("c")],
		);

		expect(ids(lists)).toEqual(["c", "a"]);
	});

	it("are the same whatever the order of their keys", () => {
		const old = createStored("a", "Captain", "2026-12-20T10:00:00.000Z");
		const unit = old.list.units[0];
		if (!unit) throw new Error("The unit is missing.");
		const reordered = {
			...createStored("b", "Captain"),
			list: {
				units: [{ items: unit.items, points: 80, name: "Captain" }],
				about: old.list.about,
			},
		};

		expect(ids(mergeLists([old], [reordered]))).toEqual(["b"]);
	});

	it("are only kept up to a limit", () => {
		const many = Array.from({ length: MAX_LISTS }, (_, index) =>
			createStored(`${index}`, `Unit ${index}`),
		);
		const lists = mergeLists(many, [createStored("new")]);

		expect(lists).toHaveLength(MAX_LISTS);
		expect(lists[0]?.id).toBe("new");
		expect(lists.at(-1)?.id).toBe(`${MAX_LISTS - 2}`);
	});

	it("go back where they were when deleting them is taken back", () => {
		const [a, b, c] = ["12", "11", "10"].map((day) =>
			createStored(day, day, `2026-12-${day}T10:00:00.000Z`),
		);
		if (!a || !b || !c) throw new Error("The lists are missing.");

		expect(mergeLists([a, c], [b])).toEqual([a, b, c]);
	});

	it("stay as they are when they're there already", () => {
		const kept = createStored("a");
		const sent = { ...kept, name: "Sent again" };

		expect(mergeLists([kept], [sent, sent])).toEqual([kept]);
	});

	it("are put in order when an account takes over those of a browser", () => {
		const account = ["10", "12"].map((day) =>
			createStored(`account ${day}`, day, `2026-12-${day}T10:00:00.000Z`),
		);
		const browser = [
			createStored("browser 11", "11", "2026-12-11T10:00:00.000Z"),
			// The same as one in the account, which it was imported after.
			createStored("browser 13", "10", "2026-12-13T10:00:00.000Z"),
		];

		expect(ids(mergeLists(account, browser))).toEqual([
			"browser 13",
			"account 12",
			"browser 11",
		]);
	});
});

describe("renamed lists", () => {
	const lists = [createStored("a"), createStored("b")];
	const names = (renamed: StoredList[]) => renamed.map(({ name }) => name);

	it("have the name that the player typed, without the spaces around it", () => {
		expect(names(renameList(lists, "b", "  Tuesday night "))).toEqual([
			"List a",
			"Tuesday night",
		]);
	});

	it("have names no longer than the account takes", () => {
		const [, renamed] = renameList(lists, "b", "x".repeat(500));

		expect(renamed?.name).toHaveLength(MAX_LIST_NAME_LENGTH);
	});

	it("stay as they were with a name that has nothing in it, or the one that they have", () => {
		expect(renameList(lists, "b", "   ")).toBe(lists);
		expect(renameList(lists, "b", " List b ")).toBe(lists);
		expect(renameList(lists, "c", "Tuesday night")).toBe(lists);
	});
});

describe("stored lists", () => {
	it("are read back", () => {
		const lists = [createStored("a"), createStored("b", "Captain")];

		expect(parseStoredLists(JSON.parse(JSON.stringify(lists)))).toEqual(lists);
	});

	it("leave out what isn't a list", () => {
		const good = createStored("a");
		const broken = [
			null,
			"list",
			{ ...good, id: 1 },
			{ ...good, list: { about: [], units: [{ name: "Captain" }] } },
			{
				...good,
				list: {
					about: [],
					units: [{ name: "Squad", items: [{ name: "Rifle", count: "5" }] }],
				},
			},
		];

		expect(parseStoredLists([...broken, good])).toEqual([good]);
		expect(parseStoredLists({ lists: [good] })).toEqual([]);
		expect(parseStoredLists(null)).toEqual([]);
	});
});
