import { getFight } from "@/battle/simulation";
import type { Battle } from "@/battle/types";
import type { Repeats } from "@/simulation/repeats";
import type { Fight, SimulationResult } from "@/simulation/types";
import type { AnalysisRequest, AnalysisResponse } from "@/simulation/worker";
import { useEffect, useRef, useState } from "react";

export interface BattleAnalysis {
	/** What was simulated. The player may have changed something since then. */
	battle: Battle;
	fight: Fight;
	result: SimulationResult;
	/** Null if it takes too many activations like this one to destroy the unit. */
	repeats?: Detail<Repeats | null>;
}

/** Something that takes longer to find out. Until it's ready, it belongs to an earlier battle. */
interface Detail<T> {
	battle: Battle;
	value: T;
}

interface AnalysisState {
	/** Null if nothing can happen. It can belong to an earlier battle while the new one is simulated. */
	analysis: BattleAnalysis | null;
	/** Set if the battle couldn't be simulated. */
	isFailed: boolean;
}

/** Simulates a battle in the background every time it changes. */
export function useAnalysis(battle: Battle): AnalysisState {
	const worker = useRef<Worker>(null);
	const lastId = useRef(0);
	const [analysis, setAnalysis] = useState<BattleAnalysis | null>(null);
	const [failed, setFailed] = useState<Battle | null>(null);

	useEffect(() => {
		worker.current = new Worker(
			new URL("../simulation/worker.ts", import.meta.url),
		);
		return () => worker.current?.terminate();
	}, []);

	useEffect(() => {
		const id = ++lastId.current;
		const fight = getFight(battle);
		if (!fight || !worker.current) {
			setAnalysis(null);
			return;
		}

		worker.current.onmessage = ({ data }: MessageEvent<AnalysisResponse>) => {
			if (data.id !== id) return;

			const { result, repeats, isFailed } = data;
			if (isFailed) setFailed(battle);
			if (result) {
				setAnalysis((previous) => ({ ...previous, battle, fight, result }));
			}
			if (repeats !== undefined) {
				setAnalysis(
					(previous) =>
						previous && { ...previous, repeats: { battle, value: repeats } },
				);
			}
		};
		// Failures of the fights themselves come as messages. This is for the worker itself.
		worker.current.onerror = (event) => {
			event.preventDefault();
			setFailed(battle);
		};
		worker.current.postMessage({ id, fight } satisfies AnalysisRequest);
	}, [battle]);

	return { analysis, isFailed: failed === battle };
}
