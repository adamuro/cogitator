import { cn } from "@/lib/utils";
import { Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "./button";

export function AddButton({
	className,
	children,
	...props
}: ComponentProps<"button">) {
	return (
		<Button
			variant="ghost"
			size="sm"
			className={cn("text-muted-foreground", className)}
			{...props}
		>
			<Plus />
			{children}
		</Button>
	);
}
