import { setTimeout } from "node:timers/promises";

const MOST_TRIES = 3;
/** How long to wait before the second try, in milliseconds. Before the third one, it's twice as long. */
const PAUSE = 5_000;

/** Downloads a page or a file, and tries again if that doesn't work at once. */
export async function download(url: string): Promise<string> {
	for (let tries = 1; ; tries++) {
		try {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`The answer was ${response.status}.`);
			return await response.text();
		} catch (error) {
			const problem = `Could not download ${url}.`;
			if (tries === MOST_TRIES) throw new Error(problem, { cause: error });
			console.warn(`${problem} Trying again…`);
			await setTimeout(PAUSE * tries);
		}
	}
}
