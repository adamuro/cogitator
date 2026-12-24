"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { getShownTheme, subscribeToTheme, switchTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const LABEL = "Dark theme";

/** Whether the page is dark. The server can't know, which matters little: the styles place the knob. */
function useIsDark() {
	return useSyncExternalStore(
		subscribeToTheme,
		() => getShownTheme() === "dark",
		() => true,
	);
}

/** How the knob and its icons move when the theme changes, which the styles of the other theme start. */
const MOTION =
	"transition-[translate,rotate,opacity] motion-reduce:transition-none";

/**
 * A track with the sun and the moon, and a knob over the theme that the page shows. The styles place the knob, so that
 * it's right before the app has loaded.
 */
function Track({ className }: { className?: string }) {
	return (
		<span
			aria-hidden
			className={cn(
				"relative block h-7 w-13 shrink-0 rounded-full bg-muted inset-ring inset-ring-border",
				className,
			)}
		>
			<Sun className="absolute top-[7px] left-[7px] size-3.5 text-muted-foreground" />
			<Moon className="absolute top-[7px] right-[7px] size-3.5 text-muted-foreground" />
			{/* It bounces a little as it arrives. The page doesn't stop it while the colours change. */}
			<span
				data-theme-motion
				className={cn(
					"absolute top-[3px] left-[3px] grid size-[22px] place-items-center rounded-full bg-knob text-foreground shadow-knob duration-[420ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] dark:translate-x-6",
					MOTION,
				)}
			>
				<Sun
					data-theme-motion
					strokeWidth={2.25}
					className={cn(
						"col-start-1 row-start-1 size-3.5 duration-300 dark:-rotate-90 dark:opacity-0",
						MOTION,
					)}
				/>
				<Moon
					data-theme-motion
					strokeWidth={2.25}
					className={cn(
						"col-start-1 row-start-1 size-3.5 rotate-90 opacity-0 duration-300 dark:rotate-0 dark:opacity-100",
						MOTION,
					)}
				/>
			</span>
		</span>
	);
}

/** Switches between the light and the dark page. It's easier to hit than it looks. */
export function ThemeSwitch({ className }: { className?: string }) {
	const isDark = useIsDark();
	return (
		<button
			type="button"
			role="switch"
			aria-checked={isDark}
			aria-label={LABEL}
			onClick={switchTheme}
			className={cn(
				"group relative flex shrink-0 cursor-pointer rounded-full outline-none before:absolute before:-inset-x-1.5 before:-inset-y-2 focus-visible:ring-[3px] focus-visible:ring-ring/50",
				className,
			)}
		>
			<Track className="group-hover:bg-accent" />
		</button>
	);
}

/** The same in a menu, where the whole row switches. */
export function ThemeRow({ className }: { className?: string }) {
	const isDark = useIsDark();
	return (
		<Button
			variant="ghost"
			role="switch"
			aria-checked={isDark}
			onClick={switchTheme}
			className={cn(className, "justify-between pr-2")}
		>
			<span className="flex items-center gap-3">
				<Moon />
				{LABEL}
			</span>
			<Track />
		</Button>
	);
}
