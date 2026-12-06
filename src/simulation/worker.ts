import { type Repeats, simulateRepeats } from "./repeats";
import { simulate } from "./simulate";
import type { Fight, SimulationResult } from "./types";

export interface AnalysisRequest {
	id: number;
	fight: Fight;
}

/** Every part is sent as soon as it's ready. */
export interface AnalysisResponse {
	id: number;
	result?: SimulationResult;
	/** Null if it takes too many activations like this one to destroy the unit. */
	repeats?: Repeats | null;
	/** Set if the fight couldn't be simulated. */
	isFailed?: boolean;
}

let timeout: ReturnType<typeof setTimeout>;

addEventListener("message", ({ data }: MessageEvent<AnalysisRequest>) => {
	// Only the latest fight matters, so this stops the one before.
	clearTimeout(timeout);
	run(data.id, analyse(data));
});

/**
 * Runs an analysis step by step, so that a newer one can interrupt it. A failure is sent with the id
 * of its fight, so that it isn't mistaken for a failure of a newer one.
 */
function run(id: number, analysis: Generator<void>) {
	timeout = setTimeout(() => {
		try {
			if (!analysis.next().done) run(id, analysis);
		} catch {
			send({ id, isFailed: true });
		}
	});
}

function* analyse({ id, fight }: AnalysisRequest): Generator<void> {
	const result = simulate(fight);
	send({ id, result });
	yield;

	send({ id, repeats: simulateRepeats(fight, result) });
}

function send(response: AnalysisResponse) {
	postMessage(response);
}
