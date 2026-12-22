import {
	Crosshair,
	Gem,
	type LucideIcon,
	Package,
	Sword,
	TriangleAlert,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Loadout } from "@/lists/describe";

interface LoadoutLinesProps {
	loadout: Loadout;
	/** What the list has that the unit couldn't be set up with, or nothing. */
	problems: string;
	className?: string;
}

/**
 * What a unit of a list attacks with, a line for each type of attack, and a line each for its wargear, its enhancement
 * and what it couldn't be set up with. Icons say what's in each.
 */
export function LoadoutLines({
	loadout,
	problems,
	className,
}: LoadoutLinesProps) {
	const { ranged, melee, wargear, enhancement } = loadout;
	const isEmpty =
		ranged.length + melee.length + wargear.length === 0 &&
		!enhancement &&
		!problems;
	if (isEmpty) return null;

	return (
		<span
			className={cn(
				"mt-1 block space-y-0.5 text-xs leading-snug text-muted-foreground",
				className,
			)}
		>
			{ranged.length > 0 && (
				<Line icon={Crosshair} label="Ranged">
					<ItemList items={ranged} />
				</Line>
			)}
			{melee.length > 0 && (
				<Line icon={Sword} label="Melee">
					<ItemList items={melee} />
				</Line>
			)}
			{wargear.length > 0 && (
				<Line icon={Package} label="Wargear">
					<ItemList items={wargear} />
				</Line>
			)}
			{enhancement && (
				<Line icon={Gem} label="Enhancement">
					{enhancement}
				</Line>
			)}
			{problems && <Line icon={TriangleAlert}>{problems}</Line>}
		</span>
	);
}

interface LineProps {
	icon: LucideIcon;
	/** For screen readers, where the text doesn't say it. */
	label?: string;
	children: ReactNode;
}

/** Lines that are too long go on below the text, not the icon. */
function Line({ icon: Icon, label, children }: LineProps) {
	return (
		<span className="flex gap-1.5">
			<Icon className="mt-[0.2em] size-3 shrink-0 opacity-70" />
			<span className="min-w-0">
				{label && <span className="sr-only">{label}: </span>}
				{children}
			</span>
		</span>
	);
}

interface ItemListProps {
	/** How many there are only shows when there's more than one. */
	items: { name: string; count?: number }[];
}

/** Names with how many there are, which only break between them, unless one is too long for a line by itself. */
export function ItemList({ items }: ItemListProps) {
	return items.map(({ name, count = 1 }, index) => (
		<Fragment key={name}>
			{index > 0 && " "}
			<span className="inline-block max-w-full">
				{count > 1 && `${count}×\u00a0`}
				{name}
				{index < items.length - 1 && ","}
			</span>
		</Fragment>
	));
}
