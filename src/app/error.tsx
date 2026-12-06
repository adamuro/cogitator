"use client";

import { Button } from "@/components/ui/button";
import { clearStoredState } from "@/hooks/stored-state";

/** Shown when the app crashes, for example because the remembered fight is from an old version. */
export default function ErrorPage() {
	function startAgain() {
		clearStoredState();
		location.reload();
	}

	return (
		<main className="space-y-6 px-4 pt-[20vh] text-center">
			<h1 className="font-bold text-3xl [font-stretch:115%]">
				The Cogitator has failed
			</h1>
			<p className="text-muted-foreground">
				Something is wrong with this fight, so it can't be shown.
			</p>
			<Button onClick={startAgain}>Start a new fight</Button>
		</main>
	);
}
