import { Cog } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface WorkingProps {
	className?: string;
	children: ReactNode;
}

/** Says what the app is doing, below a turning cog in the middle of what's below the header. */
export function Working({ className, children }: WorkingProps) {
	return (
		<div
			role="status"
			className={cn(
				"grid h-[calc(100dvh-3.5rem)] place-content-center justify-items-center gap-4 px-5 text-center text-muted-foreground",
				className,
			)}
		>
			<Cog className="size-12 animate-[spin_4s_linear_infinite] stroke-[1.5] text-primary motion-reduce:animate-none" />
			{children}
		</div>
	);
}
