import { describe, expect, test } from "@jest/globals";
import { diff, type Json, patch } from "../patch";

/** Turns the base into the value with the changes between them. */
function apply(base: Json, value: Json): Json {
	const change = diff(base, value);
	return change === undefined ? base : patch(base, change);
}

describe("The changes between two values", () => {
	test("are nothing when the values are the same, whatever the order of their keys", () => {
		expect(
			diff({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }),
		).toBeUndefined();
	});

	test("only list the keys of an object that changed", () => {
		expect(diff({ a: 1, b: 2, c: 3 }, { a: 1, b: 5 })).toEqual({
			b: 5,
			"-": ["c"],
		});
	});

	test("only list the items of a list that changed, by their ids and names", () => {
		const base = [
			{ id: "x", name: "Rifle", count: 1 },
			{ id: "y", name: "Knife", count: 2 },
		];
		expect(
			diff(base, [base[0] as Json, { id: "y", name: "Knife", count: 3 }]),
		).toEqual({ "y|Knife": { count: 3 } });
	});

	test("wrap objects and lists that replace something", () => {
		expect(diff(1, { a: 1 })).toEqual([{ a: 1 }]);
		expect(diff({ a: ["x"] }, { a: ["y"] })).toEqual({ a: [["y"]] });
	});
});

describe("Applying the changes", () => {
	const cases: [string, Json, Json][] = [
		["a changed number", 1, 2],
		["a changed key", { a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } }],
		["added and removed keys", { a: 1, b: 2 }, { a: 1, c: { d: 4 } }],
		["a changed list of values", { keywords: ["A", "B"] }, { keywords: ["B"] }],
		[
			"a changed item",
			[
				{ id: "x", n: 1 },
				{ id: "y", n: 2 },
			],
			[
				{ id: "x", n: 1 },
				{ id: "y", n: 5 },
			],
		],
		[
			"added and removed items",
			[{ id: "x" }, { id: "y" }],
			[{ id: "y" }, { id: "z", n: 1 }],
		],
		[
			"items in another order",
			[{ id: "x" }, { id: "y" }, { id: "z" }],
			[{ id: "z" }, { id: "x" }, { id: "y" }],
		],
		["an object instead of a number", { a: 1 }, { a: { b: 2 } }],
		["a list of values instead of items", { a: [{ id: "x" }] }, { a: ["x"] }],
		["null", { a: { b: 1 } }, { a: null }],
	];
	test.each(cases)("restores %s", (_, base, value) => {
		expect(apply(base, value)).toEqual(value);
	});

	test("to a newer version keeps what it added, and leaves out changes to items that it no longer has", () => {
		const change = diff(
			[
				{ id: "x", n: 1 },
				{ id: "y", n: 1 },
			],
			[
				{ id: "x", n: 2 },
				{ id: "y", n: 3 },
			],
		);
		const newer: Json = [
			{ id: "x", n: 1, extra: true },
			{ id: "w", n: 1 },
		];
		expect(patch(newer, change ?? null)).toEqual([
			{ id: "x", n: 2, extra: true },
			{ id: "w", n: 1 },
		]);
	});

	test("to a newer version leaves out the changes to an object that it no longer has", () => {
		const change = diff(
			{ wargear: { name: "Drone", extra: 0 }, count: 1 },
			{ wargear: { name: "Drone", extra: 2 }, count: 4 },
		);
		expect(patch({ count: 1 }, change ?? null)).toEqual({ count: 4 });
	});

	test("to a newer version leaves out the changes to an item that another one has taken the place of", () => {
		const change = diff(
			[{ id: "weapon-1", name: "Rifle", count: 1 }],
			[{ id: "weapon-1", name: "Rifle", count: 4 }],
		);
		const newer = [{ id: "weapon-1", name: "Flamer", count: 1 }];
		expect(patch(newer, change ?? null)).toEqual(newer);
	});

	test("to a newer version finds an item that has moved, if it's the only one of its name", () => {
		const isOn = (id: string, name: string, active = false) => ({
			id,
			name,
			active,
		});
		const change = diff(
			[isOn("a-1", "Damaged"), isOn("a-2", "Aura")],
			[isOn("a-1", "Damaged", true), isOn("a-2", "Aura", true)],
		);
		const newer = [
			isOn("a-1", "New"),
			isOn("a-2", "Damaged"),
			isOn("a-3", "Aura"),
			isOn("a-4", "Aura"),
			isOn("b-1", "Damaged"),
		];
		expect(patch(newer, change ?? null)).toEqual([
			newer[0],
			isOn("a-2", "Damaged", true),
			...newer.slice(2),
		]);
	});

	test("to a newer version puts the items that it added after those whose order is known", () => {
		const change = diff([{ id: "x" }, { id: "y" }], [{ id: "y" }, { id: "x" }]);
		expect(
			patch([{ id: "x" }, { id: "new" }, { id: "y" }], change ?? null),
		).toEqual([{ id: "y" }, { id: "x" }, { id: "new" }]);
	});
});
