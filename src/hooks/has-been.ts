import { useState } from "react";

/** Whether something has been true at any time since the component is there, such as whether a window has been open. */
export function useHasBeen(isNow: boolean): boolean {
	const [hasBeen, setHasBeen] = useState(isNow);
	if (isNow && !hasBeen) setHasBeen(true);
	return isNow || hasBeen;
}
