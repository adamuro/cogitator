"use client";

import {
	ChevronUp,
	Download,
	Ellipsis,
	type LucideIcon,
	Share,
	SquarePlus,
} from "lucide-react";
import { useId, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Collapse } from "@/components/ui/collapse";
import {
	askToInstall,
	canAskToInstall,
	isInstalledByHand,
	subscribeToInstalling,
} from "@/lib/install";
import { cn } from "@/lib/utils";

const LABEL = "Install the app";

interface InstallRowProps {
	className?: string;
	/** Called as the browser asks the player, such as to close the menu that the row is in. */
	onAsk: () => void;
}

/**
 * Puts the app on the home screen of a phone. The browser asks the player, or the row says what to press where pages
 * can't make it ask. It's not there in the installed app, nor in browsers that can't install it.
 */
export function InstallRow({ className, onAsk }: InstallRowProps) {
	const canAsk = useSyncExternalStore(
		subscribeToInstalling,
		canAskToInstall,
		() => false,
	);
	const [isOpen, setOpen] = useState(false);
	const steps = useId();

	if (canAsk) {
		const ask = () => {
			void askToInstall();
			onAsk();
		};
		return (
			<Button variant="ghost" onClick={ask} className={className}>
				<Download />
				{LABEL}
			</Button>
		);
	}
	if (!isInstalledByHand()) return null;

	return (
		// One row of the menu, whose steps come right below it.
		<div>
			<Button
				variant="ghost"
				aria-expanded={isOpen}
				aria-controls={steps}
				onClick={() => setOpen(!isOpen)}
				className={className}
			>
				<Download />
				{LABEL}
				<ChevronUp
					className={cn(
						"ml-auto text-muted-foreground transition-[rotate] duration-300 motion-reduce:transition-none",
						!isOpen && "rotate-180",
					)}
				/>
			</Button>
			<Collapse id={steps} isOpen={isOpen}>
				{/* As far in as the label. */}
				<div className="space-y-1.5 pt-1 pr-3 pb-3 pl-10 text-sm text-muted-foreground">
					<ol className="list-decimal space-y-1.5 pl-4">
						<li>
							Press <Target icon={Share}>Share</Target> in your browser, which
							can be{" "}
							<span className="whitespace-nowrap">
								behind <Target icon={Ellipsis} />
								<span className="sr-only">three dots</span>
							</span>
						</li>
						<li>
							Choose <Target icon={SquarePlus}>Add to Home Screen</Target>
						</li>
					</ol>
					{/* Such as in the browser that an app opens links in. */}
					<p>Not there? Open this page in Safari first.</p>
				</div>
			</Collapse>
		</div>
	);
}

interface TargetProps {
	icon: LucideIcon;
	children?: string;
}

/** What the player looks for on their phone, by its icon and its name, which stay on one line. */
function Target({ icon: Icon, children }: TargetProps) {
	return (
		<span className="font-medium whitespace-nowrap text-foreground">
			<Icon className="inline-block size-4 -translate-y-px" />
			{children && ` ${children}`}
		</span>
	);
}
