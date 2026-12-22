import type { NextRequest } from "next/server";
import {
	isYellowscribeArmy,
	isYellowscribeCode,
	toYellowscribeNames,
	YELLOWSCRIBE_URL,
} from "@/lists/yellowscribe";

/** How long Yellowscribe gets to answer. */
const TIMEOUT = 10_000;

/**
 * Gets the list that Yellowscribe keeps under a code, which browsers can't ask it for themselves. Only the names in it
 * are passed on, without the rules text that comes with them.
 */
export async function GET(request: NextRequest) {
	const code = request.nextUrl.searchParams.get("code")?.trim() ?? "";
	if (!isYellowscribeCode(code)) {
		return Response.json({ error: "Not a code" }, { status: 400 });
	}

	try {
		const response = await fetch(
			`${YELLOWSCRIBE_URL}?id=${code.toLowerCase()}`,
			{
				cache: "no-store",
				signal: AbortSignal.timeout(TIMEOUT),
			},
		);
		// Codes are deleted after ten minutes.
		if (response.status === 404) {
			return Response.json({ error: "No such list" }, { status: 404 });
		}
		const value: unknown = response.ok ? await response.json() : null;
		if (!isYellowscribeArmy(value)) {
			return Response.json({ error: "No answer" }, { status: 502 });
		}
		return Response.json(toYellowscribeNames(value), {
			headers: { "Cache-Control": "no-store" },
		});
	} catch {
		return Response.json({ error: "No answer" }, { status: 502 });
	}
}
