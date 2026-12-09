import { Table2 } from "lucide-react";
import type { ReactNode } from "react";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";

interface TableToggleProps {
	isTable: boolean;
	onChange: (isTable: boolean) => void;
}

/** Shows the numbers of a chart in a table instead. */
export function TableToggle({ isTable, onChange }: TableToggleProps) {
	return (
		<Toggle
			pressed={isTable}
			onClick={() => onChange(!isTable)}
			aria-label="Show as a table"
			title="Show as a table"
			className="px-2"
		>
			<Table2 className="size-4" />
		</Toggle>
	);
}

interface ChartOrTableProps {
	isTable: boolean;
	/** The chart and its legend. */
	chart: ReactNode;
	table: ReactNode;
}

/** The table takes the place of the chart, at the same size, so the card doesn't change. */
export function ChartOrTable({ isTable, chart, table }: ChartOrTableProps) {
	return (
		<div className="relative flex grow flex-col">
			<div className={cn("flex grow flex-col", isTable && "invisible")}>
				{chart}
			</div>
			{isTable && (
				<div className="@container absolute inset-0 overflow-y-auto">
					{table}
				</div>
			)}
		</div>
	);
}
