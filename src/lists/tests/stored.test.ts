import { describe, expect, it } from "@jest/globals";
import {
	addList,
	MAX_LISTS,
	parseStoredLists,
	restoreList,
	type StoredList,
} from "../stored";

function createStored(id: string, name = "Intercessor Squad"): StoredList {
	return {
		id,
		importedAt: "2026-12-22T10:00:00.000Z",
		name: `List ${id}`,
		army: "Space Marines",
		size: 1,
		list: {
			about: ["Space Marines"],
			units: [{ name, points: 80, items: [{ name: "Intercessor", count: 5 }] }],
		},
	};
}

describe("imported lists", () => {
	it("come first", () => {
		const lists = addList([createStored("a", "Captain")], createStored("b"));

		expect(lists.map(({ id }) => id)).toEqual(["b", "a"]);
	});

	it("are kept once when they're imported again", () => {
		const lists = addList(
			[createStored("a", "Captain"), createStored("b")],
			createStored("c"),
		);

		expect(lists.map(({ id }) => id)).toEqual(["c", "a"]);
	});

	it("are only kept up to a limit", () => {
		const many = Array.from({ length: MAX_LISTS }, (_, index) =>
			createStored(`${index}`, `Unit ${index}`),
		);
		const lists = addList(many, createStored("new"));

		expect(lists).toHaveLength(MAX_LISTS);
		expect(lists[0]?.id).toBe("new");
		expect(lists.at(-1)?.id).toBe(`${MAX_LISTS - 2}`);
	});

	it("go back where they were when deleting them is taken back", () => {
		const [a, b, c] = ["a", "b", "c"].map((id) => createStored(id, id));
		if (!a || !b || !c) throw new Error("The lists are missing.");

		expect(restoreList([a, c], b, 1)).toEqual([a, b, c]);
		expect(restoreList([a, c], b, 5)).toEqual([a, c, b]);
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
