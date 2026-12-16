import { expect, it } from "@jest/globals";
import type { Situation } from "@/simulation/types";
import { NO_SITUATION } from "../simulation";
import { fitSituation, getFacts, toggleFact } from "../situation";
import { createUnit } from "../unit";
import { createSquad } from "./fixtures";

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

it("forgets that a unit was engaged with another one once it isn't engaged any more", () => {
	const elsewhere = {
		...NO_SITUATION,
		attackerEngaged: true,
		engagedElsewhere: true,
	};

	expect(toggleFact(elsewhere, "attackerEngaged")).toEqual(NO_SITUATION);
});

it("knows which unit was engaged in fights that didn't tell", () => {
	const { attackerEngaged, engagedElsewhere, targetEngaged, ...older } =
		NO_SITUATION;
	const squad = createUnit(createSquad());
	const tank = createUnit(createSquad({ keywords: ["VEHICLE"] }));
	const convert = (engaged: boolean, ...units: Parameters<typeof getUnits>) =>
		fitSituation(
			{ ...older, cover: true, engaged } as unknown as Situation,
			...getUnits(...units),
		);
	const getUnits = (attacker = squad, defender = squad) =>
		[attacker, defender] as const;
	const cover = { ...NO_SITUATION, cover: true };

	expect(convert(false)).toEqual(cover);
	expect(convert(true)).toEqual({ ...cover, attackerEngaged: true });
	expect(convert(true, tank, tank)).toEqual({
		...cover,
		attackerEngaged: true,
	});
	// Every weapon of the squad could shoot, so it was the tank that was engaged with others.
	expect(convert(true, squad, tank)).toEqual({ ...cover, targetEngaged: true });
});

it("leaves the facts alone if they're all there", () => {
	expect(fitSituation(still)).toBe(still);
});
