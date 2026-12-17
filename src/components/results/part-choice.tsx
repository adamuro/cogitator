import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import type { Part } from "./parts";

interface PartChoiceProps {
	/** What the parts are, such as "weapons". */
	noun: string;
	/** In the order in which they attack. */
	parts: Part[];
	/** The id of the one that the results are about, or null if they're about all of them. */
	chosen: string | null;
	onChoose: (id: string | null) => void;
	className?: string;
}

/** Chooses between the results of all parts of an attack together and those of one of them. */
export function PartChoice({
	noun,
	parts,
	chosen,
	onChoose,
	className,
}: PartChoiceProps) {
	return (
		<fieldset className={cn("flex flex-wrap gap-1.5", className)}>
			<legend className="sr-only">{noun}</legend>
			<Toggle pressed={chosen === null} onClick={() => onChoose(null)}>
				All {noun}
			</Toggle>
			{parts.map(({ id, name, color }) => (
				<Toggle
					key={id}
					pressed={id === chosen}
					onClick={() => onChoose(id)}
					className="flex items-center gap-2"
				>
					<span
						className="size-2 shrink-0 rounded-full"
						style={{ backgroundColor: color }}
					/>
					{name}
				</Toggle>
			))}
		</fieldset>
	);
}
