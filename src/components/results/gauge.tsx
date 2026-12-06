import { cn } from "@/lib/utils";

interface GaugeProps {
	chance: number;
	/** Sets the height. */
	className: string;
}

/** A bar that fills up from the bottom as far as a chance. */
export function Gauge({ chance, className }: GaugeProps) {
	return (
		<div
			className={cn(
				"mt-1 flex items-end overflow-hidden rounded-[4px] bg-accent",
				className,
			)}
		>
			<div
				className="w-full bg-primary transition-[height] duration-300"
				style={{ height: `${chance * 100}%` }}
			/>
		</div>
	);
}
