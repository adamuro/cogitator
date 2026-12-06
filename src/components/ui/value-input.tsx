"use client";

import { cn } from "@/lib/utils";
import { type ComponentProps, useState } from "react";

interface ValueInputProps<T>
	extends Omit<ComponentProps<"input">, "value" | "onChange"> {
	label: string;
	/** What is shown while nobody is typing. */
	value: string | number;
	/** Returns null if the text isn't valid. */
	parse: (text: string) => T | null;
	onChange: (value: T) => void;
}

/** A value that can be changed by clicking on it. Invalid values are never saved. */
export function ValueInput<T>({
	label,
	value,
	parse,
	onChange,
	className,
	...props
}: ValueInputProps<T>) {
	const [draft, setDraft] = useState<string | null>(null);

	return (
		<input
			{...props}
			aria-label={label}
			aria-invalid={draft !== null && parse(draft) === null}
			autoComplete="off"
			value={draft ?? value}
			onFocus={(event) => event.target.select()}
			onBlur={() => setDraft(null)}
			onChange={({ target }) => {
				setDraft(target.value);
				const parsed = parse(target.value);
				if (parsed !== null) onChange(parsed);
			}}
			className={cn(
				"h-8 w-11 rounded-md bg-transparent text-center font-semibold text-base outline-none transition-colors hover:bg-accent focus:bg-accent focus:ring-2 focus:ring-ring aria-invalid:ring-2 aria-invalid:ring-primary",
				className,
			)}
		/>
	);
}

interface NameInputProps {
	label: string;
	value: string;
	onChange: (name: string) => void;
}

export function NameInput(props: NameInputProps) {
	return (
		<ValueInput
			{...props}
			parse={(text) => text.trim() || null}
			className="-ml-1.5 field-sizing-content h-auto w-auto min-w-24 max-w-[calc(100%+0.375rem)] px-1.5 py-1 text-left text-[length:inherit]"
		/>
	);
}

interface StatProps<T> extends ValueInputProps<T> {
	/** The abbreviation used on datasheets, such as "AP". */
	short: string;
}

/** A characteristic with its abbreviation above it. */
export function Stat<T>({ short, ...props }: StatProps<T>) {
	return (
		<div className="relative flex-1 rounded-md bg-muted text-center">
			<span
				aria-hidden
				className="pointer-events-none absolute inset-x-0 top-1.5 text-muted-foreground text-xs leading-none"
			>
				{short}
			</span>
			<ValueInput {...props} title={props.label} className="h-11 w-full pt-4" />
		</div>
	);
}
