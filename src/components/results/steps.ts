import type { Step } from "@/simulation/types";

/** The name of each step of the attacks, wherever results are shown step by step. */
export const STEP_LABELS: Record<Step, string> = {
	attacks: "Attacks",
	hits: "Hits",
	wounds: "Wounds",
	unsaved: "Unsaved",
	damage: "Damage",
	slain: "Slain",
};
