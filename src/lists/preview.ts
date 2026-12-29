import { formatCount } from "@/battle/outcome";
import type { ReadList, ReadUnit } from "./types";

/** Apps show less of it than this. */
const MAX_LENGTH = 300;

/**
 * Sums up a list for the preview of a link to it, such as "Space Marines · Gladius Task Force · 3 units: Intercessor
 * Squad + Captain, 2× Chaos Rhino".
 */
export function describeSharedList({ about, units }: ReadList): string {
	const names = nameUnits(units);
	const counts = new Map<string, number>();
	for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
	const all = [...counts]
		.map(([name, count]) => (count > 1 ? `${count}× ${name}` : name))
		.join(", ");
	const text = `${[...about, formatCount(names.length, "unit")].join(" · ")}: ${all}`;
	return text.length > MAX_LENGTH
		? `${text.slice(0, MAX_LENGTH - 1).trimEnd()}…`
		: text;
}

/** The name of each unit of a list, those attached to each other as one. */
function nameUnits(units: ReadUnit[]): string[] {
	const names: string[] = [];
	const groups = new Map<number, number>();
	for (const { name, group } of units) {
		const place = group === undefined ? undefined : groups.get(group);
		if (place !== undefined) names[place] += ` + ${name}`;
		else {
			if (group !== undefined) groups.set(group, names.length);
			names.push(name);
		}
	}
	return names;
}
