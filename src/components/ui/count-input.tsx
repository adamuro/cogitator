import { Minus, Plus } from "lucide-react";
import { parseNumber } from "@/lib/parse";
import { Button } from "./button";
import { ValueInput } from "./value-input";

/** No unit has nearly as many models or weapons, and more would only make the fight slow. */
export const MAX_COUNT = 99;

interface CountInputProps {
	/** What is counted, for example "Bolt rifles". */
	label: string;
	value: number;
	/** The most that's allowed, such as the weapons that the models can hold. */
	max?: number;
	onChange: (value: number) => void;
}

export function CountInput({
	label,
	value,
	max = MAX_COUNT,
	onChange,
}: CountInputProps) {
	const highest = Math.min(max, MAX_COUNT);

	return (
		<div className="flex w-fit shrink-0 items-center rounded-md bg-muted">
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={`Fewer ${label}`}
				disabled={value === 0}
				onClick={() => onChange(value - 1)}
				className="w-7 text-muted-foreground"
			>
				<Minus />
			</Button>
			<ValueInput
				label={`Number of ${label}`}
				value={value}
				parse={(text) => parseNumber(text, 0, highest)}
				onChange={onChange}
				inputMode="numeric"
				className="w-7"
			/>
			<Button
				variant="ghost"
				size="icon-sm"
				aria-label={`More ${label}`}
				disabled={value >= highest}
				onClick={() => onChange(value + 1)}
				className="w-7 text-muted-foreground"
			>
				<Plus />
			</Button>
		</div>
	);
}
