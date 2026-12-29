import "server-only";

import { openList, type SharedList } from "@/lists/share";
import { loadCatalogue } from "./catalogue";

/** Far more than a list takes, which is usually 200 to 500 characters for 2,000 points. */
const MAX_CODE_LENGTH = 4000;

/**
 * Reads the list of a link, for its preview. Returns null if the link is broken, which the app then says, or if it's too
 * long, which it then opens without a preview.
 */
export async function openSharedList(code: string): Promise<SharedList | null> {
	if (code.length > MAX_CODE_LENGTH) return null;

	try {
		return openList(code, await loadCatalogue());
	} catch {
		return null;
	}
}
