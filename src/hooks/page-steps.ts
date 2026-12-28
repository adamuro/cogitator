"use client";

import { useEffect, useMemo, useState } from "react";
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
	visitPlace,
	WHOLE_FIGHT,
} from "@/battle/steps";
import type { Battle, Side } from "@/battle/types";
import { goOn, goTo, type Trail } from "@/lib/trail";
import { usePageBack } from "./back";

/** The steps that the player was at, which they come back to from another page of the site. */
let kept = FIRST_STEPS;

/**
 * The steps that the player took on the page, which going back leads back through: the choice of both units, the fight,
 * and the windows that fights open from.
 * @param fight All of the player's fight, of which a step can show just a part.
 */
export function usePageSteps(fight: Battle) {
	const [trail, setTrail] = useState(kept);
	const { step } = trail;
	const shown = useMemo(() => showPart(fight, step.part), [fight, step.part]);
	const leaveStep = () => leave(trail, shown, window.scrollY);

	usePageBack(trail.before.length, {
		goTo: (place) => {
			const there = goTo(leaveStep(), place);
			if (there) setTrail(there);
			return there !== null;
		},
		restart: () => {
			// Even the same steps would have React go through the whole page again, just as the player opens it.
			if (trail !== FIRST_STEPS) setTrail(FIRST_STEPS);
		},
	});
	useEffect(() => {
		// The browser itself goes back to how far down the page was after another one.
		kept = { ...trail, step: { ...trail.step, top: undefined } };
	}, [trail]);
	// After the choice of a unit has scrolled to the one that's chosen already.
	useEffect(() => {
		if (step.top === undefined) return;
		window.scrollTo({ top: step.top, behavior: "instant" });
	}, [step]);

	return {
		step,
		/** The part of the fight that's on show. */
		shown,
		/** Whether a fight between two units is there, but only a part of it on show, since the player went back. */
		isFightHidden: getPart(fight) === "all" && step.part !== "all",
		/** Shows all of a fight that the player changed. */
		show: (changed: Battle) => setTrail(showChanged(leaveStep(), changed)),
		/** Shows the fight again after the player went back from it. */
		showFight: () => setTrail(goOn(leaveStep(), WHOLE_FIGHT)),
		/** Goes on with the unit that was on a side already, as the player set it up. */
		keepUnit: (side: Side) =>
			setTrail(
				goOn(leaveStep(), {
					part: getPart({ ...shown, [side]: fight[side] }),
				}),
			),
		/** Goes to another place in the choice of a unit. */
		visit: (place: Place) => {
			const left = leaveStep();
			const there = visitPlace(left, place);
			if (there !== left) setTrail(there);
		},
		changeFirstUnit: () => setTrail(changeFirstUnit(leaveStep())),
		openWindow: (window: PageWindow) => {
			const left = leaveStep();
			setTrail(goOn(left, { ...left.step, window, top: undefined }));
		},
		closeWindow: () => setTrail(closeWindows(leaveStep())),
		/** Starts over, without a way back to the steps before. */
		restart: () => setTrail(FIRST_STEPS),
		/** The steps that lead to what's on show, to go back to them once the player takes back what they do next. */
		trail,
		restore: (before: Trail<PageStep>) => {
			const { step, ...others } = closeWindows(before);
			// The page stays where it is, wherever it was then.
			setTrail({ ...others, step: { ...step, top: undefined } });
		},
	};
}
