"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** The narrowest a column can be, in pixels: room for "10–14" and a gap. */
const MIN_COLUMN = 52;
/** Fewer columns than this side by side are hard to read across. */
const MIN_COLUMNS = 2;

export interface NumberRow {
	/** Lower case, unless it's a name. */
	name: string;
	/** One for each number. */
	values: string[];
}

interface NumberTableProps {
	/** What the numbers mean, such as "models slain". */
	label: string;
	/** From left to right, like the x axis of the chart. */
	numbers: string[];
	rows: NumberRow[];
}

/**
 * Shows the values of a chart with its numbers from left to right. Numbers that don't fit next to each
 * other continue in another block below, so the table fills the card without scrolling sideways.
 */
export function NumberTable({ label, numbers, rows }: NumberTableProps) {
	const tableRef = useRef<HTMLTableElement>(null);
	const [perBlock, setPerBlock] = useState(numbers.length);
	const count = numbers.length;

	useLayoutEffect(() => {
		const table = tableRef.current;
		const container = table?.parentElement;
		const names = table?.querySelector("th");
		if (!container || !names) return;

		const fitColumns = () => {
			const space = container.clientWidth - names.offsetWidth;
			const fitting = Math.max(MIN_COLUMNS, Math.floor(space / MIN_COLUMN));
			const blocks = Math.ceil(count / fitting);
			setPerBlock(Math.ceil(count / blocks));
		};
		fitColumns();
		// The names get wider when the rows change, as well as the card.
		const observer = new ResizeObserver(fitColumns);
		observer.observe(container);
		observer.observe(names);
		return () => observer.disconnect();
	}, [count]);

	const size = Math.max(1, Math.min(perBlock, count));
	const blocks = Array.from({ length: Math.ceil(count / size) }, (_, block) =>
		// The last block keeps the columns of the others, so that they line up.
		Array.from({ length: size }, (_, index) => block * size + index),
	);

	return (
		<table ref={tableRef} className="w-full text-sm">
			{blocks.map((indexes, block) => (
				<tbody key={indexes[0]}>
					<tr className="text-muted-foreground">
						<th
							className={cn(
								"w-px pr-3 pb-1.5 text-left align-bottom font-normal",
								block > 0 && "pt-5",
							)}
						>
							<Name>{label}</Name>
						</th>
						{indexes.map((index) => (
							<th
								key={index}
								// The numbers share the room equally, like the points of a chart.
								style={{ width: `${100 / size}%` }}
								className="px-1.5 pb-1.5 text-center align-bottom font-normal"
							>
								{numbers[index]}
							</th>
						))}
					</tr>
					{rows.map(({ name, values }) => (
						<tr key={name} className="border-t">
							<th className="w-px py-1.5 pr-3 text-left align-top font-normal">
								<Name>{name}</Name>
							</th>
							{indexes.map((index) => (
								<td
									key={index}
									className="px-1.5 text-center whitespace-nowrap"
								>
									{values[index]}
								</td>
							))}
						</tr>
					))}
				</tbody>
			))}
		</table>
	);
}

/** Long names wrap, so that they leave room for the numbers. */
function Name({ children }: { children: string }) {
	return (
		<div className="w-max max-w-24 first-letter:uppercase @md:max-w-44">
			{children}
		</div>
	);
}
