import { describe, expect, it } from "@jest/globals";
import { goOn, goTo, startTrail, type Trail } from "@/lib/trail";
import { EMPTY_BATTLE, setUnit } from "../sides";
import {
	changeFirstUnit,
	closeWindows,
	FIRST_STEPS,
	getPart,
	leave,
	type PageStep,
	type PageWindow,
	type Place,
	showChanged,
	showPart,
	visit,
	visitPlace,
} from "../steps";
import type { Battle } from "../types";
import { createUnit, setModelCount } from "../unit";
import { createSquad } from "./fixtures";

const squad = createUnit(createSquad(), "Faction");
const enemy = createUnit(createSquad({ id: "enemy", name: "Enemy" }), "Orks");
const attacking = setUnit(EMPTY_BATTLE, "attacker", squad);
const defending = setUnit(EMPTY_BATTLE, "defender", enemy);
const fight = setUnit(attacking, "defender", enemy);

const ALL: Place = {};
const ORKS: Place = { army: "Orks" };
const MATCHUPS: PageWindow = { kind: "matchups", list: "list" };

/** Where the player went, with the place that they're at now as the last one. */
function getPlaces<Step extends Place>({ before, step }: Trail<Step>) {
	return [...before, step].map(({ army, list, query }) =>
		[army ?? list ?? "all", query].filter(Boolean).join(" "),
	);
}

describe("the choice of a unit", () => {
	/** Goes from one place to the next, as if each were pressed. */
	const go = (first: Place, ...places: Place[]) =>
		places.reduce(
			(trail: Trail<Place>, place) => visit(trail, place),
			startTrail(first),
		);

	it("goes a step further into an army or a list", () => {
		expect(getPlaces(go(ALL, ORKS))).toEqual(["all", "Orks"]);
		expect(getPlaces(go(ALL, ORKS, { list: "waaagh" }))).toEqual([
			"all",
			"Orks",
			"waaagh",
		]);
	});

	it("goes back to where the player came from, rather than there once more", () => {
		const trail = go(ALL, ORKS, ALL);
		expect(getPlaces(trail)).toEqual(["all"]);
		expect(trail.after).toEqual([{ army: "Orks" }]);
		expect(getPlaces(go(ALL, ORKS, { list: "waaagh" }, ALL))).toEqual(["all"]);
	});

	it("goes up to all armies without a way back down", () => {
		// The window starts at the army of the unit that's chosen already.
		expect(getPlaces(go(ORKS, ALL))).toEqual(["all"]);
		expect(getPlaces(go(ORKS, { ...ORKS, query: "boy" }, ALL))).toEqual([
			"all",
		]);
	});

	it("takes one step for a search, however much the player types", () => {
		const typed = go(ALL, { query: "b" }, { query: "bo" }, { query: "boy" });
		expect(getPlaces(typed)).toEqual(["all", "all boy"]);
		expect(getPlaces(visit(typed, { query: "" }))).toEqual(["all"]);
	});

	it("searches an army on top of it", () => {
		const typed = go(ALL, ORKS, { ...ORKS, query: "b" });
		expect(getPlaces(typed)).toEqual(["all", "Orks", "Orks b"]);
		expect(getPlaces(visit(typed, ORKS))).toEqual(["all", "Orks"]);
		expect(getPlaces(visit(typed, ALL))).toEqual(["all"]);
	});

	it("stays where it is if that's where the player goes", () => {
		const trail = go(ALL, ORKS);
		expect(visit(trail, ORKS)).toBe(trail);
		expect(visit(trail, { ...ORKS, query: "" })).toBe(trail);
	});

	it("starts a new place at its top, and comes back to where the player left one", () => {
		const left = { ...startTrail<Place>({ top: 300 }) };
		const inArmy = visit(left, ORKS);
		expect(inArmy.step.top).toBeUndefined();
		expect(visit(inArmy, ALL).step.top).toBe(300);
	});
});

describe("the part of a fight that's on show", () => {
	it("is all that there is of it", () => {
		expect(getPart(EMPTY_BATTLE)).toBe("none");
		expect(getPart(attacking)).toBe("attacker");
		expect(getPart(defending)).toBe("defender");
		expect(getPart(fight)).toBe("all");
	});

	it("hides what the player chose afterwards, and keeps how they set up the rest", () => {
		const [trooper] = squad.models;
		if (!trooper) throw new Error("The squad has no models.");
		const seven = setModelCount(squad, trooper, 7);
		const changed: Battle = { ...fight, attacker: seven, attackType: "melee" };
		expect(showPart(changed, "all")).toBe(changed);
		expect(showPart(changed, "none")).toBe(EMPTY_BATTLE);
		const shown = showPart(changed, "attacker");
		expect(shown.attacker).toBe(seven);
		expect(shown.attackType).toBe("melee");
		expect(shown.defender).toBeNull();
	});
});

describe("the steps of the page", () => {
	/** The page that the player presses something on, for each fight that they get to by it. */
	const choose = (trail: Trail<PageStep>, shown: Battle, changed: Battle) =>
		showChanged(leave(trail, shown, 0), changed);
	const getParts = ({ before, step }: Trail<PageStep>) =>
		[...before, step].map(({ part, window }) =>
			window ? `${part} below ${window.kind}` : part,
		);

	/** The steps to a fight, through the choices of both units. */
	const inArmy = visitPlace(leave(FIRST_STEPS, EMPTY_BATTLE, 0), ORKS);
	const second = choose(inArmy, EMPTY_BATTLE, attacking);
	const third = choose(second, attacking, fight);
	const open = (trail: Trail<PageStep>, shown: Battle, window: PageWindow) => {
		const left = leave(trail, shown, 0);
		return goOn(left, { ...left.step, window });
	};

	it("lead from one choice to the other, and to the fight", () => {
		expect(getParts(third)).toEqual(["none", "none", "attacker", "all"]);
		expect(getPlaces(third)).toEqual(["all", "Orks", "all", "all"]);
	});

	it("show the choice again once the player goes back, whatever became of the fight", () => {
		const back = goTo(third, 1);
		expect(back?.step).toMatchObject({ part: "none", army: "Orks" });
		expect(goTo(third, 2)?.step.part).toBe("attacker");
	});

	it("don't have one for each change to a fight", () => {
		expect(getParts(choose(third, fight, fight))).toEqual(getParts(third));
	});

	it("don't have another one if the only unit makes way for another", () => {
		const other = setUnit(EMPTY_BATTLE, "attacker", enemy);
		const there = visitPlace(leave(second, attacking, 0), ORKS);
		const changed = choose(there, attacking, other);
		expect(changed.before).toBe(there.before);
		// It's still in the same army, for all that there is of the fight now.
		expect(changed.step).toEqual({ ...ORKS, part: "all" });
	});

	it("lead back to the window that a fight opened from", () => {
		const window = open(third, fight, MATCHUPS);
		const opened = choose(window, fight, fight);
		expect(getParts(opened)).toEqual([...getParts(window), "all"]);
		expect(goTo(opened, opened.before.length - 1)?.step.window).toBe(MATCHUPS);
	});

	it("keep the page below a window as it was, though a fight opened from it", () => {
		const window = open(inArmy, EMPTY_BATTLE, MATCHUPS);
		expect(getPlaces(window)).toEqual(["all", "Orks", "Orks"]);
		const opened = choose(window, EMPTY_BATTLE, fight);
		expect(getParts(opened)).toEqual([
			"none",
			"none",
			"none below matchups",
			"all",
		]);
	});

	it("close every window for a fight that the player takes back", () => {
		const window = open(third, fight, MATCHUPS);
		expect(getParts(closeWindows(window))).toEqual(getParts(third));
		expect(closeWindows(third)).toBe(third);
	});

	it("don't mix up the places of both choices", () => {
		// The attacker was chosen from the Orks too, but going up is about the defender.
		const there = visitPlace(leave(second, attacking, 0), ORKS);
		expect(getPlaces(there)).toEqual(["all", "Orks", "all", "Orks"]);
		const up = visitPlace(leave(there, attacking, 0), ALL);
		expect(getPlaces(up)).toEqual(["all", "Orks", "all"]);
		expect(up.step.part).toBe("attacker");
	});

	it("go back to where the first unit was chosen", () => {
		const there = visitPlace(leave(second, attacking, 0), ORKS);
		const back = changeFirstUnit(there);
		expect(getPlaces(back)).toEqual(["all", "Orks"]);
		expect(back.step.part).toBe("none");
	});

	it("don't go back to a window for that", () => {
		const window = open(FIRST_STEPS, EMPTY_BATTLE, MATCHUPS);
		const chosen = choose(window, EMPTY_BATTLE, attacking);
		expect(changeFirstUnit(chosen)).toMatchObject({
			before: [],
			step: { part: "none" },
		});
	});

	it("start the choice of the first unit over if it was there from the start", () => {
		expect(changeFirstUnit(FIRST_STEPS)).toEqual({
			before: [],
			step: { part: "none" },
			after: [],
		});
	});
});
