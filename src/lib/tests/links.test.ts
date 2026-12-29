import { runInNewContext } from "node:vm";
import { describe, expect, it } from "@jest/globals";
import { getFightAddress, getFightPath } from "@/battle/share";
import { getListPath } from "@/lists/share";
import { IS_LINK, readLink } from "../links";

const read = (address: string) => readLink(new URL(address, "https://a.b"));
const isLink = (address: string) =>
	runInNewContext(IS_LINK, { location: new URL(address, "https://a.b") });

describe("the address of a page", () => {
	it("opens the fight or the list of a link", () => {
		const fight = { kind: "fight", code: "a-b_c" };
		expect(read(getFightPath("a-b_c"))).toEqual(fight);
		expect(read(getFightAddress("a-b_c"))).toEqual(fight);
		expect(read(getListPath("a-b_c"))).toEqual({ kind: "list", code: "a-b_c" });
	});

	it("opens nothing else on the other pages", () => {
		for (const path of ["/", "/privacy", "/list/", "/#about"]) {
			expect(read(path)).toBeUndefined();
		}
	});

	it("tells the pages of links from the others before they're shown", () => {
		expect(isLink(getFightPath("a-b_c"))).toBe(true);
		expect(isLink(getListPath("a-b_c"))).toBe(true);
		expect(isLink("/")).toBe(false);
		expect(isLink("/best-units-against/boyz")).toBe(false);
	});
});
