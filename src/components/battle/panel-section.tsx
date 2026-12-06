import type { ReactNode } from "react";

interface PanelSectionProps {
	title: string;
	children: ReactNode;
}

/** A part of the settings of a unit. */
export function PanelSection({ title, children }: PanelSectionProps) {
	return (
		<section className="space-y-2">
			<h3 className="text-muted-foreground text-sm">{title}</h3>
			{children}
		</section>
	);
}
