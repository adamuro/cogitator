import { useEffect, useState } from "react";

/** How many groups are remembered of each kind of work, so that the player can go back to them without waiting. */
const MAX_KNOWN = 12;
/** More than this would take more memory than the time that they save is worth. */
const MAX_WORKERS = 6;

/** Requests that are done, and remembered, together, such as those that rank the units of an army. */
export interface Group<Request> {
	/** What they're about, which tells groups that were done apart. */
	key: string;
	requests: Request[];
}

/** The responses to the groups that were done, by their keys, the last one at the end. Each kind of work has its own. */
export type Known<Response> = Map<string, Response[]>;

interface WorkState<Response> {
	/** For each group, in the order of its requests. Null until all are there, so that nothing moves while the player reads. */
	responses: Response[][] | null;
	/** How many requests there are to do, and how many of them are done already. */
	total: number;
	done: number;
	/** Set if nothing could be done. */
	isFailed: boolean;
}

/**
 * Has workers do groups of requests in the background, apart from those that are known already.
 * @param latest The groups, which are the same ones for as long as their keys are.
 * @param startWorker Starts a worker that answers each request with one response. The same function each time.
 */
export function useWork<Request, Response extends { isFailed?: boolean }>(
	latest: Group<Request>[],
	known: Known<Response>,
	startWorker: () => Worker,
): WorkState<Response> {
	const key = getKey(latest);
	// The same groups can come as new objects, such as from the account, which mustn't start the work all over.
	const [groups, setGroups] = useState(latest);
	if (getKey(groups) !== key) setGroups(latest);
	const [state, setState] = useState({ key: "", done: 0, isFailed: false });

	useEffect(() => {
		const key = getKey(groups);
		const missing = getMissing(groups, known);
		const requests = missing.flatMap((group) => group.requests);
		if (requests.length === 0) return;
		return doAll<Request, Response>(
			requests,
			startWorker,
			(responses) => {
				const isReady = responses.size === requests.length;
				const isFailed =
					isReady &&
					missing.length === groups.length &&
					[...responses.values()].every((response) => response.isFailed);
				if (isReady && !isFailed) {
					for (const { key, requests } of groups) {
						remember(
							known,
							key,
							known.get(key) ??
								requests.flatMap((request) => responses.get(request) ?? []),
						);
					}
				}
				setState({ key, done: responses.size, isFailed });
			},
			() => setState({ key, done: 0, isFailed: true }),
		);
	}, [groups, known, startWorker]);

	const missing = getMissing(latest, known);
	const { done, isFailed } =
		state.key === key ? state : { done: 0, isFailed: false };
	return {
		responses:
			missing.length === 0
				? latest.map((group) => known.get(group.key) ?? [])
				: null,
		total: missing.reduce((sum, { requests }) => sum + requests.length, 0),
		done,
		isFailed,
	};
}

/** Tells groups apart from others that can take their place. */
function getKey(groups: Group<unknown>[]): string {
	return groups.map(({ key }) => key).join(" ");
}

/** The groups that have to be done. */
function getMissing<Request>(
	groups: Group<Request>[],
	known: Known<unknown>,
): Group<Request>[] {
	return groups.filter(({ key }) => !known.has(key));
}

/** Remembers a group as the last one, and forgets the first one if there are too many. */
function remember<Response>(
	known: Known<Response>,
	key: string,
	responses: Response[],
) {
	known.delete(key);
	known.set(key, responses);
	const [oldest] = known.keys();
	if (known.size > MAX_KNOWN && oldest !== undefined) known.delete(oldest);
}

/**
 * Shares requests between workers, each of which gets another one as soon as it's done with the last.
 * @param onProgress Called with all responses so far, each time that there's a new one.
 * @param onError Called if the workers themselves fail. What fails in a request comes as its response.
 * @returns A function that stops them.
 */
function doAll<Request, Response>(
	requests: Request[],
	startWorker: () => Worker,
	onProgress: (responses: ReadonlyMap<Request, Response>) => void,
	onError: () => void,
): () => void {
	const waiting = requests.values();
	const responses = new Map<Request, Response>();
	const workers: Worker[] = [];
	const stop = () => {
		for (const worker of workers) worker.terminate();
	};

	for (let count = getWorkerCount(requests.length); count > 0; count--) {
		const worker = startWorker();
		let current: Request | undefined;
		const doNext = () => {
			current = waiting.next().value;
			if (current === undefined) worker.terminate();
			else worker.postMessage(current);
		};
		worker.onmessage = ({ data }: MessageEvent<Response>) => {
			if (current !== undefined) responses.set(current, data);
			doNext();
			onProgress(responses);
		};
		worker.onerror = (event) => {
			event.preventDefault();
			stop();
			onError();
		};
		workers.push(worker);
		doNext();
	}
	return stop;
}

/** Leaves a processor to the page itself, if there are several. */
function getWorkerCount(requests: number): number {
	const free = (navigator.hardwareConcurrency || 2) - 1;
	return Math.min(requests, MAX_WORKERS, Math.max(1, free));
}
