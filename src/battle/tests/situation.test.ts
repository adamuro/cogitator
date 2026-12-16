import { expect, it } from "@jest/globals";
import { NO_SITUATION } from "../simulation";
import { fitSituation, getFacts, toggleFact } from "../situation";

const still = { ...NO_SITUATION, stationary: true };

it("knows that a unit which didn't move at all has barely moved", () => {
	expect(getFacts(NO_SITUATION)).toBe(NO_SITUATION);
	expect(getFacts(still).steady).toBe(true);
	expect(getFacts({ ...NO_SITUATION, steady: true }).stationary).toBe(false);
});

it("switches facts on and off", () => {
	const cover = toggleFact(NO_SITUATION, "cover");

	expect(cover).toEqual({ ...NO_SITUATION, cover: true });
	expect(toggleFact(cover, "cover")).toEqual(NO_SITUATION);
});

it("switches off that a unit didn't move at all once it moved further", () => {
	expect(toggleFact(still, "steady")).toEqual(NO_SITUATION);
	expect(toggleFact({ ...still, steady: true }, "steady")).toEqual(
		NO_SITUATION,
	);
	expect(toggleFact({ ...still, steady: true }, "stationary")).toEqual({
		...NO_SITUATION,
		steady: true,
	});
});

it("leaves the facts alone if they're all there", () => {
	expect(fitSituation(still)).toBe(still);
});
