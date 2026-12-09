import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface CardProps {
	title: string;
	/** Shown next to the title. */
	action?: ReactNode;
	/** Takes a whole row of the page. */
	wide?: boolean;
	/** Set while the content still belongs to an earlier fight. */
	isOutdated?: boolean;
	children: ReactNode;
}

export function Card({ title, action, wide, isOutdated, children }: CardProps) {
	return (
		<section
			className={cn(
				"flex min-w-0 grow flex-col rounded-xl bg-card p-5 transition-opacity duration-300",
				wide ? "basis-full" : "basis-80",
				isOutdated && "pointer-events-none opacity-50",
			)}
		>
			<div className="mb-3 flex min-h-8 items-center justify-between gap-4">
				<h3 className="leading-tight font-semibold">{title}</h3>
				{action}
			</div>
			{children}
		</section>
	);
}
