import { cn } from "@/lib/utils";

export interface LegendItem {
	id: string;
	name: string;
	color: string;
	/** Looks like the mark in the chart: a dot for bars, a line, a band or an upright tick. */
	mark?: "dot" | "line" | "band" | "tick";
}

/** As many letters fit next to each other on phones, in the longest names of two columns. */
const LETTERS_IN_COLUMNS = 32;

/**
 * Explains the colours of a chart, in a row, or on phones in two columns in the middle, which line up when it takes
 * more lines. Long names are in one column there, such as those of units with a character.
 */
export function Legend({ items }: { items: LegendItem[] }) {
	return (
		<ul
			className={cn(
				"mt-4 grid justify-center gap-x-6 gap-y-1 text-sm text-muted-foreground sm:flex sm:flex-wrap sm:justify-start sm:gap-x-4",
				// The gap to an empty second column would push one name alone off the middle.
				items.length > 1 &&
					getLongestName(items, 0) + getLongestName(items, 1) <=
						LETTERS_IN_COLUMNS &&
					"grid-cols-[repeat(2,auto)]",
			)}
		>
			{items.map(({ id, name, color, mark = "dot" }) => (
				<li key={id} className="flex items-center gap-2">
					{/* On phones every mark takes as much room as the widest, so that the names line up. */}
					<span className="flex shrink-0 justify-center max-sm:w-4">
						<span
							className={cn(
								mark === "dot" && "size-2.5 rounded-full",
								mark === "line" && "h-0.5 w-4 rounded-full",
								mark === "band" && "h-2.5 w-4 rounded-xs opacity-40",
								mark === "tick" && "h-3 w-0.5 rounded-full",
							)}
							style={{ backgroundColor: color }}
						/>
					</span>
					<span className="inline-block first-letter:uppercase">{name}</span>
				</li>
			))}
		</ul>
	);
}

/** The letters of the longest name in the first or second of two columns. */
function getLongestName(items: LegendItem[], column: 0 | 1): number {
	return Math.max(
		0,
		...items
			.filter((_, index) => index % 2 === column)
			.map(({ name }) => name.length),
	);
}
