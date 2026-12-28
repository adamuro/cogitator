"use client";

import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { catchError, type ErrorInfo } from "next/error";
import { useEffect, useState } from "react";
import { describeFight, type SharedFight } from "@/battle/share";
import type { Battle } from "@/battle/types";
import { Failure } from "@/components/failure";
import { catalogue } from "@/hooks/catalogue";
import { BATTLE_KEY } from "@/lib/storage";
import { startUnits } from "@/lib/units";
import { ReportButton } from "./report-button";

/** Lets the player report what went wrong once the app inside it crashes, together with the fight that it crashed with. */
export const Failsafe = catchError(function FailedApp(
	_props: Record<string, unknown>,
	{ error }: ErrorInfo,
) {
	const fight = useFailedFight();
	return (
		<Failure>
			<ReportButton
				fight={fight}
				error={error}
				variant="secondary"
				size="default"
			/>
		</Failure>
	);
});

/** The fight that the app crashed with. Null until it's there, or if it's too broken for a link. */
function useFailedFight(): SharedFight | null {
	const client = useQueryClient();
	const [fight, setFight] = useState<SharedFight | null>(null);
	useEffect(() => {
		// Whatever made the app crash can go wrong here too. The report then goes without the fight.
		describeRemembered(client)
			.then(setFight)
			.catch(() => {});
	}, [client]);
	return fight;
}

/** Describes the fight that the app remembers. It does so before it shows a change, so it's the one that it crashed with. */
async function describeRemembered(
	client: QueryClient,
): Promise<SharedFight | null> {
	const remembered = localStorage.getItem(BATTLE_KEY);
	if (!remembered) return null;

	// They can still wait for the result of the fight that made the app crash.
	startUnits();
	const { units, stratagems, detachments } =
		await client.ensureQueryData(catalogue);
	const byId = <T extends { id: string }>(items: T[]) =>
		new Map(items.map((item) => [item.id, item]));
	return describeFight(
		JSON.parse(remembered) as Battle,
		byId(units),
		byId(stratagems),
		byId(detachments),
	);
}
