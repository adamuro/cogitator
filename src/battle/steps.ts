import { goOn, goTo, startTrail, type Trail } from "@/lib/trail";
import { EMPTY_BATTLE, getSide } from "./sides";
import type { Battle, Side } from "./types";

/** Where the player is in the choice of a unit: among all armies, in one of them or in an imported list. */
export interface Place {
	army?: string;
	/** The id of the list. */
	list?: string;
	/** What they search for there. */
	query?: string;
	/** How far down they were when they left it, which they come back to. */
	top?: number;
}

/**
 * Goes to another place in the choice of a unit. If the player came from there, it goes back, so that going back again
 * doesn't lead to where they just were. Nothing leads down from all armies, which are above the others.
 * @param isSameChoice Whether an earlier step is one of this choice, if the trail has others too.
 */
export function visit<Step extends Place>(
	trail: Trail<Step>,
	place: Place,
	isSameChoice: (step: Step) => boolean = () => true,
): Trail<Step> {
	if (isAt(trail.step, place)) return trail;
	let first = trail.before.length;
	for (const step of [...trail.before].reverse()) {
		if (!isSameChoice(step)) break;
		first -= 1;
		if (isAt(step, place)) return goTo(trail, first) ?? trail;
	}
	const { army, list, query } = place;
	const step = { ...trail.step, army, list, query, top: undefined };
	if (!army && !list && !query) {
		return { before: trail.before.slice(0, first), step, after: [] };
	}
	// Each letter of a search isn't a step of its own.
	const isTyping =
		trail.step.query && army === trail.step.army && list === trail.step.list;
	return isTyping ? { ...trail, step } : goOn(trail, step);
}

function isAt(step: Place, { army, list, query = "" }: Place): boolean {
	return (
		step.army === army && step.list === list && (step.query ?? "") === query
	);
}

/** What of the player's fight is on show: all of it, just one side, which they choose the other one for, or nothing. */
export type Part = "all" | "none" | Side;

export function getPart({ attacker, defender }: Battle): Part {
	if (attacker && defender) return "all";
	if (attacker) return "attacker";
	return defender ? "defender" : "none";
}

/** The part of a fight that's on show, with everything that the player chose for it. */
export function showPart(battle: Battle, part: Part): Battle {
	if (part === "all") return battle;
	return part === "none" ? EMPTY_BATTLE : getSide(battle, part);
}

/** A window that a fight can open from, which going back from the fight leads back to. */
export type PageWindow =
	| { kind: "matchups" | "ranking"; list: string }
	| { kind: "attackers" };

/**
 * A step of the page: the choice of a unit for one side, the fight itself, or a window on top of either. Going back
 * only hides the part of the fight that the player chose afterwards, so nothing that they set up is lost.
 */
export interface PageStep extends Place {
	part: Part;
	window?: PageWindow;
}

/** The step that shows all that there is of the fight, which can be nothing yet. */
export const WHOLE_FIGHT: PageStep = { part: "all" };

export const FIRST_STEPS: Trail<PageStep> = startTrail(WHOLE_FIGHT);

/** Remembers how the player leaves the step on show. The fight can be another one by the time that they're back. */
export function leave(
	trail: Trail<PageStep>,
	shown: Battle,
	top: number,
): Trail<PageStep> {
	return { ...trail, step: { ...trail.step, part: getPart(shown), top } };
}

/**
 * Shows all of a fight that the player changed. It's a step further if that's another page, such as the choice of the
 * defender once there's an attacker, or if they chose it in a window.
 * @param trail The one that the player leaves.
 */
export function showChanged(
	trail: Trail<PageStep>,
	changed: Battle,
): Trail<PageStep> {
	const { step } = trail;
	return step.window || step.part !== getPart(changed)
		? goOn(trail, WHOLE_FIGHT)
		: { ...trail, step: { ...step, ...WHOLE_FIGHT, top: undefined } };
}

/** Goes to another place in the choice that's on show, by the unit that it's for. */
export function visitPlace(
	trail: Trail<PageStep>,
	place: Place,
): Trail<PageStep> {
	return visit(
		trail,
		place,
		({ part, window }) => part === trail.step.part && !window,
	);
}

/** Goes back to where the player chose the only unit that's on show, or to the choice itself if they didn't here. */
export function changeFirstUnit(trail: Trail<PageStep>): Trail<PageStep> {
	const shown = trail.before.map(({ part, window }) => (window ? null : part));
	return (
		goTo(trail, shown.lastIndexOf("none")) ?? {
			...trail,
			step: { part: "none" },
		}
	);
}

/** Goes back to the page that windows are open on. */
export function closeWindows(trail: Trail<PageStep>): Trail<PageStep> {
	const last = trail.before.map(({ window }) => window).lastIndexOf(undefined);
	return trail.step.window ? (goTo(trail, last) ?? trail) : trail;
}
