import {
	startTransition,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { getAttackers } from "@/battle/attackers";
import type { Played } from "@/battle/played";
import { getFight } from "@/battle/simulation";
import type { Battle } from "@/battle/types";
import type { Progress } from "@/simulation/progress";
import type { SequenceResult } from "@/simulation/sequence";
import type { Fight, SimulationResult } from "@/simulation/types";
import type {
	Simulated,
	SimulationRequest,
	SimulationResponse,
} from "@/simulation/worker";

export interface BattleAnalysis {
	/** What was simulated. The player may have changed something since then. */
	battle: Battle;
	fight: Fight;
	result: SimulationResult;
	/** Null if it takes too many activations like this one to destroy the unit. */
	repeats?: Detail<Progress | null>;
}

/** Something that takes longer to find out. Until it's ready, it belongs to an earlier battle. */
interface Detail<T> {
	battle: Battle;
	value: T;
}

interface AnalysisState<Analysis> {
	/** Null if nothing can happen. It can belong to an earlier battle while the new one is simulated. */
	analysis: Analysis | null;
	/** Set if the battle couldn't be simulated. */
	isFailed: boolean;
	/** Tries again. It's only there if what simulates battles didn't load, for example without a connection. */
	retry: (() => void) | null;
}

/**
 * Simulates a battle in the background every time it changes.
 * @param played What came out of the first one, if the server has played it out already.
 */
export function useAnalysis(
	battle: Battle,
	played?: Played | null,
): AnalysisState<BattleAnalysis> {
	const { simulate, retry } = useSimulator(true);
	const [first] = useState(() => (played ? analyse(battle, played) : null));
	const [analysis, setAnalysis] = useState(first);
	const [failed, setFailed] = useState<Battle | null>(null);

	useEffect(() => {
		const known = first?.battle === battle ? first : null;
		const fight = known ? null : getFight(battle);
		// Together with what else changes once the app has read what it remembers, rather than before it.
		if (!fight) startTransition(() => setAnalysis(known));
		// React draws the result in small steps, so that phones still answer to touches.
		simulate(fight && { fight }, ({ result, repeats, isFailed }) =>
			startTransition(() => {
				if (isFailed) setFailed(battle);
				if (fight && result) {
					setAnalysis((previous) => ({ ...previous, battle, fight, result }));
				}
				if (repeats !== undefined) {
					setAnalysis(
						(previous) =>
							previous && { ...previous, repeats: { battle, value: repeats } },
					);
				}
			}),
		);
	}, [battle, first, simulate]);

	return { analysis, isFailed: failed === battle, retry };
}

/** Puts together what came out of a battle with one attacker. It's null for one with several. */
function analyse(battle: Battle, played: Played): BattleAnalysis | null {
	const fight = "result" in played ? getFight(battle) : null;
	if (!fight || !("result" in played)) return null;
	const { result, repeats } = played;
	return { battle, fight, result, repeats: { battle, value: repeats } };
}

/** What happens while several units attack the same target, and what each of them does on its own. */
export interface SequenceAnalysis {
	/** The fight of each unit as it was simulated. The player may have changed something since then. */
	attacks: Battle[];
	/** Null for a unit that can't attack. */
	fights: (Fight | null)[];
	sequence: SequenceResult;
	alone: (SimulationResult | null)[];
}

/** What one of several units does on its own. It's null if it can't attack. */
export function pickAttack(
	{ attacks, fights, alone }: SequenceAnalysis,
	index: number,
): BattleAnalysis | null {
	const battle = attacks[index];
	const fight = fights[index];
	const result = alone[index];
	return battle && fight && result ? { battle, fight, result } : null;
}

/**
 * Simulates the attacks of several units in the background every time they change.
 * @param attacks Null while there's just one, which is an ordinary battle.
 * @param played What came out of the first ones, if the server has played them out already.
 */
export function useSequence(
	attacks: Battle[] | null,
	played?: Played | null,
): AnalysisState<SequenceAnalysis> {
	const { simulate, retry } = useSimulator();
	const [first] = useState(() =>
		attacks && played ? analyseSequence(attacks, played) : null,
	);
	const [analysis, setAnalysis] = useState(first);
	const [failed, setFailed] = useState<Battle[] | null>(null);

	useEffect(() => {
		const known = first && first.attacks === attacks ? first : null;
		const attackers = known ? [] : getAttackers(attacks ?? []);
		const canAttack = attackers.some((attacker) => attacker !== null);
		if (!canAttack) startTransition(() => setAnalysis(known));
		simulate(
			canAttack ? { attackers } : null,
			({ sequence, alone, isFailed }) =>
				startTransition(() => {
					if (isFailed) setFailed(attacks);
					if (attacks && sequence && alone) {
						const fights = attackers.map((attacker) => attacker?.fight ?? null);
						setAnalysis({ attacks, fights, sequence, alone });
					}
				}),
		);
	}, [attacks, first, simulate]);

	return { analysis, isFailed: attacks !== null && failed === attacks, retry };
}

/** Puts together what came out of the attacks of several units. It's null for a battle with one attacker. */
function analyseSequence(
	attacks: Battle[],
	played: Played,
): SequenceAnalysis | null {
	if (!("sequence" in played)) return null;
	const fights = getAttackers(attacks).map(
		(attacker) => attacker?.fight ?? null,
	);
	return { attacks, fights, ...played };
}

const startWorker = () =>
	new Worker(new URL("../simulation/worker.ts", import.meta.url));

/**
 * A worker that starts as soon as the app's script runs. Its files take several requests, one after the other, which a
 * fight that opens with the page would otherwise wait for. Null if it failed, and undefined once the page has taken it.
 */
let early: Worker | null | undefined;
if (typeof window !== "undefined") {
	early = startWorker();
	early.onerror = (event) => {
		event.preventDefault();
		early = null;
	};
}

/** Returns the early worker, or another one if the player comes back to the page. */
function takeEarlyWorker(): Worker | null {
	const worker = early === undefined ? startWorker() : early;
	early = undefined;
	return worker;
}

/**
 * Simulates something in the background, or nothing. Only what was asked for last is answered, in as many parts as it
 * takes. If the worker's files didn't load, it's asked for again as soon as the connection is back, or once the player
 * tries again.
 * @param isEarly Whether the worker starts before there's anything to simulate, so that the first result doesn't have to
 * wait for its files too.
 */
function useSimulator(isEarly = false) {
	const worker = useRef<Worker>(null);
	const lastId = useRef(0);
	const [retry, setRetry] = useState<(() => void) | null>(null);

	const stop = useCallback(() => {
		worker.current?.terminate();
		worker.current = null;
	}, []);

	useEffect(() => {
		const taken = isEarly ? takeEarlyWorker() : null;
		if (taken) {
			worker.current = taken;
			// The first fight tries again with another one, and says so if that fails too.
			taken.onerror = (event) => {
				event.preventDefault();
				stop();
			};
		}
		return stop;
	}, [isEarly, stop]);

	// It listens from the moment that the page says what didn't load, so that it can't miss the connection.
	useLayoutEffect(() => {
		if (!retry) return;
		window.addEventListener("online", retry);
		return () => window.removeEventListener("online", retry);
	}, [retry]);

	const simulate = useCallback(
		(
			simulated: Simulated | null,
			onResponse: (response: Omit<SimulationResponse, "id">) => void,
		) => {
			const id = ++lastId.current;
			if (!simulated) return setRetry(null);

			const send = () => {
				setRetry(null);
				worker.current ??= startWorker();
				worker.current.onmessage = ({
					data,
				}: MessageEvent<SimulationResponse>) => {
					if (data.id === lastId.current) onResponse(data);
				};
				// Failures of the fights themselves come as messages. This is for the worker itself, so there has to be
				// another one.
				worker.current.onerror = (event) => {
					event.preventDefault();
					stop();
					if (id === lastId.current) setRetry(() => send);
				};
				worker.current.postMessage({
					...simulated,
					id,
				} satisfies SimulationRequest);
			};
			send();
		},
		[stop],
	);
	return { simulate, retry };
}
