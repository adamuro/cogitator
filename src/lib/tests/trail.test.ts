import { describe, expect, it } from "@jest/globals";
import { goOn, goTo, startTrail, stepBack, type Trail } from "../trail";

/** A trail through the letters, at the one in brackets. */
function read(letters: string): Trail<string> {
	const [before = "", step = "", after = ""] = letters.split(/[[\]]/);
	return { before: [...before], step, after: [...after] };
}

describe("a trail", () => {
	it("starts with one step", () => {
		expect(startTrail("a")).toEqual(read("[a]"));
	});

	it("goes on from the step on show, without the ones that the player went back from", () => {
		expect(goOn(read("[a]"), "b")).toEqual(read("a[b]"));
		expect(goOn(read("a[b]cd"), "x")).toEqual(read("ab[x]"));
	});

	it("goes to a step, back or forward", () => {
		expect(goTo(read("ab[c]"), 0)).toEqual(read("[a]bc"));
		expect(goTo(read("[a]bc"), 2)).toEqual(read("ab[c]"));
		expect(goTo(read("a[b]c"), 1)).toEqual(read("a[b]c"));
	});

	it("has no step before the first one or after the last", () => {
		expect(goTo(read("a[b]c"), -1)).toBeNull();
		expect(goTo(read("a[b]c"), 3)).toBeNull();
	});

	it("goes back a step, but not from the first one", () => {
		expect(stepBack(read("a[b]c"))).toEqual(read("[a]bc"));
		expect(stepBack(read("[a]bc"))).toEqual(read("[a]bc"));
	});
});
