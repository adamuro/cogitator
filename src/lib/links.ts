import { FIGHT_PATH, readFightHash, readFightPath } from "@/battle/share";
import { LIST_PATH, readListPath } from "@/lists/share";

/** What a link that players share opens, with its code. */
export interface Link {
	kind: "fight" | "list";
	code: string;
}

/** What the address of a page opens, or undefined if that's just the page itself. */
export function readLink({
	pathname,
	hash,
}: Pick<Location, "pathname" | "hash">): Link | undefined {
	const fight = readFightPath(pathname) ?? readFightHash(hash);
	if (fight) return { kind: "fight", code: fight };
	const list = readListPath(pathname);
	return list ? { kind: "list", code: list } : undefined;
}

/** Whether the page is the one of a link, for the scripts that run before the page is shown. */
export const IS_LINK = `${JSON.stringify([FIGHT_PATH, LIST_PATH])}.some(path=>location.pathname.startsWith(path))`;
