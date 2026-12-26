"use client";

import { useEffect, useRef } from "react";
import { useBack } from "@/hooks/back";
import { cn } from "@/lib/utils";

interface NameFieldProps {
	value: string;
	/** The longest name that the player can type. */
	maxLength: number;
	onChange: (name: string) => void;
	onBlur: () => void;
	/** Called when the player presses Escape or goes back, to keep the old name. */
	onCancel: () => void;
	className?: string;
}

/** A name that the player types over the old one, which gets the focus as it appears. */
export function NameField({
	value,
	maxLength,
	onChange,
	onBlur,
	onCancel,
	className,
}: NameFieldProps) {
	const input = useRef<HTMLInputElement>(null);
	useBack(true, onCancel);

	useEffect(() => {
		input.current?.focus();
	}, []);

	return (
		<input
			ref={input}
			aria-label="Name"
			autoComplete="off"
			// Few names are in a dictionary, and phones would correct Nobz.
			autoCorrect="off"
			spellCheck={false}
			enterKeyHint="done"
			maxLength={maxLength}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onFocus={(event) => event.target.select()}
			onBlur={onBlur}
			onKeyDown={(event) => {
				if (event.key === "Escape") onCancel();
			}}
			// Larger on touch screens, since iPhones zoom in on text smaller than that when it gets the focus.
			className={cn(
				"h-8 min-w-0 flex-1 rounded-md bg-accent px-2 text-sm outline-none selection:bg-primary/40 focus:ring-2 focus:ring-ring pointer-coarse:text-base",
				className,
			)}
		/>
	);
}
