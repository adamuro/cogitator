import { cn } from "@/lib/utils";

export interface LegendItem {
	id: string;
	name: string;
	color: string;
	/** Looks like the mark in the chart: a dot for bars, a line, a band or an upright tick. */
	mark?: "dot" | "line" | "band" | "tick";
}

/** Explains the colours of a chart. */
export function Legend({ items }: { items: LegendItem[] }) {
	return (
		<ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-sm">
			{items.map(({ id, name, color, mark = "dot" }) => (
				<li key={id} className="flex items-center gap-2">
					<span
						className={cn(
							"shrink-0",
							mark === "dot" && "size-2.5 rounded-full",
							mark === "line" && "h-0.5 w-4 rounded-full",
							mark === "band" && "h-2.5 w-4 rounded-xs opacity-40",
							mark === "tick" && "h-3 w-0.5 rounded-full",
						)}
						style={{ backgroundColor: color }}
					/>
					<span className="inline-block first-letter:uppercase">{name}</span>
				</li>
			))}
		</ul>
	);
}
