import { setTimeout } from "node:timers/promises";

const MOST_TRIES = 3;
/** How long to wait before the second try, in milliseconds. Before the third one, it's twice as long. */
const PAUSE = 5_000;

/** Downloads a page or a file with text, and tries again if that doesn't work at once. */
export async function download(url: string): Promise<string> {
	const file = await downloadFile(url);
	if (!file) throw new Error(`There's nothing at ${url}.`);
	return new TextDecoder().decode(file);
}

/** Downloads any file, and tries again if that doesn't work at once. Null if there's still none after the last try. */
export async function downloadFile(url: string): Promise<ArrayBuffer | null> {
	for (let tries = 1; ; tries++) {
		try {
			const response = await fetch(url);
			if (response.status === 404 && tries === MOST_TRIES) return null;
			if (!response.ok) throw new Error(`The answer was ${response.status}.`);
			return await response.arrayBuffer();
		} catch (error) {
			const problem = `Could not download ${url}.`;
			if (tries === MOST_TRIES) throw new Error(problem, { cause: error });
			console.warn(`${problem} Trying again…`);
			await setTimeout(PAUSE * tries);
		}
	}
}
