"use client";

import { LoaderCircle } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import {
	type ComponentProps,
	createContext,
	type MouseEvent,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react";
import { cn } from "@/lib/utils";
import { getTargetPath } from "@/targets/page";

/** Whether the link around something was pressed, and what it leads to isn't there yet. */
const Pressed = createContext(false);

type TargetLinkProps = Omit<
	ComponentProps<typeof Link>,
	"href" | "prefetch"
> & {
	slug: string;
};

/**
 * A link to the page of a target. The page loads as soon as the mouse is over the link, since all of the linked ones in
 * advance would be more than 4 MB.
 */
export function TargetLink({ slug, children, ...props }: TargetLinkProps) {
	const [isNear, setNear] = useState(false);
	return (
		<Link
			{...props}
			href={getTargetPath(slug)}
			prefetch={isNear ? null : false}
			onMouseEnter={() => setNear(true)}
		>
			<TargetStatus>{children}</TargetStatus>
		</Link>
	);
}

function TargetStatus({ children }: { children: ReactNode }) {
	return <Pressed value={useLinkStatus().pending}>{children}</Pressed>;
}

interface FightLinkProps extends ComponentProps<"a"> {
	href: string;
}

/** A link to a fight in the app, which opens as a page of its own. */
export function FightLink({ href, children, ...props }: FightLinkProps) {
	const [isPressed, setPressed] = useState(false);
	useEffect(() => {
		if (!isPressed) return;
		// Browsers keep the page as it was, and show it again once the player goes back.
		const reset = () => setPressed(false);
		window.addEventListener("pageshow", reset);
		return () => window.removeEventListener("pageshow", reset);
	}, [isPressed]);

	/** With a key held, the fight opens in another tab or window, and this page stays. */
	const press = ({ metaKey, ctrlKey, shiftKey, altKey }: MouseEvent) =>
		setPressed(!(metaKey || ctrlKey || shiftKey || altKey));
	return (
		<a {...props} href={href} onClick={press}>
			<Pressed value={isPressed}>{children}</Pressed>
		</a>
	);
}

/**
 * The part of a link that makes room for a spinner while what it leads to is loading. That only shows if it takes a
 * moment, and nothing moves.
 */
export function LinkEnd({ className, children }: ComponentProps<"span">) {
	const isPressed = useContext(Pressed);
	return (
		<span
			className={cn(
				"inline-grid items-center justify-items-end *:col-start-1 *:row-start-1",
				className,
			)}
		>
			<span
				className={cn(
					"transition-opacity duration-150",
					isPressed && "opacity-0 delay-100",
				)}
			>
				{children}
			</span>
			{isPressed && (
				<span className="animate-in delay-100 duration-150 fill-mode-backwards fade-in">
					<LoaderCircle
						role="img"
						aria-label="Loading"
						className="size-4 animate-spin"
					/>
				</span>
			)}
		</span>
	);
}
