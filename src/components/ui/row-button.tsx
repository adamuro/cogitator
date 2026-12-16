import type { ComponentProps } from "react";
import { Button } from "./button";

/** An icon beside a row, which is as tall as the row, so that the buttons of rows below each other line up. */
export function RowButton(props: ComponentProps<"button">) {
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			className="h-auto w-10 shrink-0 rounded-lg bg-muted hover:bg-accent"
			{...props}
		/>
	);
}
