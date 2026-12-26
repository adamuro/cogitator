/** The steps that the player took, such as in the choice of a unit, and which of them is on show. */
export interface Trail<Step> {
	/** Those that led to the one on show, starting with the first. */
	before: Step[];
	/** The one on show. */
	step: Step;
	/** Those that the player went back from, starting with the nearest. */
	after: Step[];
}

export function startTrail<Step>(step: Step): Trail<Step> {
	return { before: [], step, after: [] };
}

/** Takes a step further, in the place of those that the player went back from. */
export function goOn<Step>(trail: Trail<Step>, step: Step): Trail<Step> {
	return { before: [...trail.before, trail.step], step, after: [] };
}

/** Shows the step at a place, which is 0 for the first one. Returns null if there's none. */
export function goTo<Step>(
	trail: Trail<Step>,
	place: number,
): Trail<Step> | null {
	const steps = [...trail.before, trail.step, ...trail.after];
	const [step, ...after] = steps.slice(Math.max(place, 0));
	return place < 0 || step === undefined
		? null
		: { before: steps.slice(0, place), step, after };
}

/** Shows the step before the one on show, or the first one again. */
export function stepBack<Step>(trail: Trail<Step>): Trail<Step> {
	return goTo(trail, trail.before.length - 1) ?? trail;
}
