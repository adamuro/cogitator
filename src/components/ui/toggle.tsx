import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** A button that stays pressed. */
export function Toggle({
	pressed,
	className,
	...props
}: ComponentProps<"button"> & { pressed: boolean }) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			className={cn(
				"min-h-8 rounded-md bg-muted px-2.5 py-1 text-left text-sm leading-tight transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 aria-pressed:bg-selected aria-pressed:text-selected-foreground aria-pressed:hover:bg-selected-hover",
				className,
			)}
			{...props}
		/>
	);
}

interface ChoiceProps<T> {
	label: string;
	options: { value: T; label: string; disabled?: boolean }[];
	value: T;
	onChange: (value: T) => void;
	className?: string;
}

/** A row of buttons of which exactly one is pressed. */
export function Choice<T extends string | number>({
	label,
	options,
	value,
	onChange,
	className,
}: ChoiceProps<T>) {
	return (
		<fieldset className={cn("flex rounded-lg bg-muted p-0.5", className)}>
			<legend className="sr-only">{label}</legend>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					aria-pressed={option.value === value}
					disabled={option.disabled}
					onClick={() => onChange(option.value)}
					className="min-h-7 flex-1 rounded-md px-2 py-1 text-sm leading-tight text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 aria-pressed:bg-accent aria-pressed:font-medium aria-pressed:text-foreground"
				>
					{option.label}
				</button>
			))}
		</fieldset>
	);
}
