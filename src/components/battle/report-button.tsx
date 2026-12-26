"use client";

import { Bug } from "lucide-react";
import {
	type ComponentProps,
	type ReactNode,
	useEffect,
	useState,
} from "react";
import { getFailureLink, getReportLink } from "@/battle/report";
import { encodeFight, type SharedFight } from "@/battle/share";
import { Button } from "@/components/ui/button";

interface ReportButtonProps
	extends Pick<ComponentProps<typeof Button>, "variant" | "size"> {
	/** The fight on show, once there's one. */
	fight: SharedFight | null;
	/** What went wrong, if the app failed, which the form then says. */
	error?: unknown;
	/** Called once the player opens it, such as to close the menu that it's in. */
	onOpen?: () => void;
	className?: string;
	/** For a label that only screen readers read where there's little room. */
	labelClassName?: string;
	/** What comes after the label. */
	children?: ReactNode;
}

/** Opens the forms for bugs on GitHub in another tab, with the link to the fight on show filled in. */
export function ReportButton({
	fight,
	error,
	variant = "ghost",
	size = "sm",
	onOpen,
	className,
	labelClassName,
	children,
}: ReportButtonProps) {
	const [code, setCode] = useState<string>();

	// The link is there before the player presses it, since browsers can block tabs that open a moment later.
	useEffect(() => {
		setCode(undefined);
		if (!fight) return;
		let isShown = true;
		encodeFight(fight)
			.then((encoded) => {
				if (isShown) setCode(encoded);
			})
			// Safari gives up on it if the player leaves the page meanwhile. The forms open without it too.
			.catch(() => {});
		return () => {
			isShown = false;
		};
	}, [fight]);

	return (
		<Button asChild variant={variant} size={size} className={className}>
			<a
				href={error ? getFailureLink(error, code) : getReportLink(code)}
				target="_blank"
				rel="noreferrer"
				title="Report a bug on GitHub"
				onClick={onOpen}
			>
				<Bug />
				<span className={labelClassName}>Report a bug</span>
				{children}
			</a>
		</Button>
	);
}
