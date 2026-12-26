"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { clearStoredState } from "@/hooks/stored-state";

interface FailureProps {
	/** What the player can do about it besides starting a new fight. */
	children?: ReactNode;
}

/** What a crash leaves of a page, for example because the remembered fight is from an old version. */
export function Failure({ children }: FailureProps) {
	function startAgain() {
		clearStoredState();
		location.reload();
	}

	return (
		<main className="space-y-6 px-4 pt-[20vh] text-center text-balance">
			<h1 className="text-3xl font-bold [font-stretch:115%]">
				The Cogitator has failed
			</h1>
			<p className="text-muted-foreground">
				Something is wrong with this fight, so it can't be shown.
			</p>
			<div className="flex flex-wrap justify-center gap-3">
				<Button onClick={startAgain}>Start a new fight</Button>
				{children}
			</div>
		</main>
	);
}
