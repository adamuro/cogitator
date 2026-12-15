import type { ReactNode } from "react";

interface SwitchProps {
	checked: boolean;
	onChange: (checked: boolean) => void;
	/** The label. */
	children: ReactNode;
}

export function Switch({ checked, onChange, children }: SwitchProps) {
	return (
		<label className="group flex cursor-pointer items-start justify-between gap-3 text-sm leading-snug">
			<span>{children}</span>
			<input
				type="checkbox"
				checked={checked}
				onChange={() => onChange(!checked)}
				className="peer sr-only"
			/>
			<span className="h-5 w-9 shrink-0 rounded-full bg-accent p-0.5 transition group-hover:brightness-125 peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring before:block before:size-4 before:rounded-full before:bg-muted-foreground before:transition-transform peer-checked:before:translate-x-4 peer-checked:before:bg-foreground" />
		</label>
	);
}
