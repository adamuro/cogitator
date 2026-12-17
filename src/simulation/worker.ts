import type { Progress } from "./progress";
import { simulateRepeats } from "./repeats";
import {
	type Attacker,
	type SequenceResult,
	simulateSequence,
} from "./sequence";
import { simulate } from "./simulate";
import type { Fight, SimulationResult } from "./types";

/** A fight, or the attack of several units on the same target. */
export type Simulated = { fight: Fight } | { attackers: (Attacker | null)[] };

export type SimulationRequest = Simulated & { id: number };

/** Every part is sent as soon as it's ready. */
export interface SimulationResponse {
	id: number;
	/** What happens in a fight. */
	result?: SimulationResult;
	/** Null if it takes too many activations like this one to destroy the unit. */
	repeats?: Progress | null;
	/** What happens while several units attack. */
	sequence?: SequenceResult;
	/** What each of those units does on its own, or null for one that can't attack. Sent with the sequence. */
	alone?: (SimulationResult | null)[];
	/** Set if it couldn't be simulated. */
	isFailed?: boolean;
}

let timeout: ReturnType<typeof setTimeout>;

addEventListener("message", ({ data }: MessageEvent<SimulationRequest>) => {
	// Only the latest fight matters, so this stops the one before.
	clearTimeout(timeout);
	run(
		data.id,
		"attackers" in data
			? analyseSequence(data.id, data.attackers)
			: analyse(data.id, data.fight),
	);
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

function* analyse(id: number, fight: Fight): Generator<void> {
	const result = simulate(fight);
	send({ id, result });
	yield;

	send({ id, repeats: simulateRepeats(fight, result) });
}

/** What the units of the last attack did on their own, since the player usually changes just one of them. */
let known = new Map<string, SimulationResult>();

function* analyseSequence(
	id: number,
	attackers: (Attacker | null)[],
): Generator<void> {
	const sequence = simulateSequence(attackers);
	const keys = attackers.map((attacker) => JSON.stringify(attacker?.fight));
	for (const [index, attacker] of attackers.entries()) {
		const key = keys[index];
		if (!attacker || !key || known.has(key)) continue;
		yield;
		known.set(key, simulate(attacker.fight));
	}
	known = new Map([...known].filter(([key]) => keys.includes(key)));
	send({ id, sequence, alone: keys.map((key) => known.get(key) ?? null) });
}

function send(response: SimulationResponse) {
	postMessage(response);
}
