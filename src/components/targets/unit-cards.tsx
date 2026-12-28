"use client";

import { ChevronsUpDown, Trophy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { ATTACK_TYPES } from "@/battle/describe";
import { formatPoints } from "@/battle/points";
import { ItemList } from "@/components/battle/loadout";
import { Button } from "@/components/ui/button";
import { OptionMenu } from "@/components/ui/option-menu";
import { Choice } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";
import type { BestUnit, TargetArmy } from "@/targets/types";
import { CARD_GRID } from "./card-grid";
import { FightLink, LinkEnd } from "./links";

/** How many units of each army show next to those of the others. The rest only show once the player chooses the army. */
const FIRST_SHOWN = 3;

const TYPES: AttackType[] = ["ranged", "melee"];

/** A unit with the address that opens its fight. */
export type LinkedUnit = Omit<BestUnit, "fight" | "type" | "points"> & {
	href: string;
};

/** The best units for each type of attack, the best first. */
export type LinkedUnits = Record<AttackType, LinkedUnit[]>;

/** What the player chose last, which the page of the next target starts with. */
let lastChoice: { type: AttackType; army?: string } = { type: "ranged" };

interface UnitCardsProps {
	/** The best units of all armies. */
	best: LinkedUnits;
	/** The best units of each army, in the order of the names of the armies. */
	armies: (TargetArmy & { units: LinkedUnits })[];
}

/**
 * A card with the best units of all armies, and one for each army. The player chooses the type of attack, and can have
 * just the card of their own army. Everything is on the page from the start, where search engines find it, and hidden as
 * long as it isn't chosen.
 */
export function UnitCards({ best, armies }: UnitCardsProps) {
	const [type, setType] = useState(lastChoice.type);
	const [chosenName, setChosenName] = useState(lastChoice.army);
	const chosen = armies.find(({ name }) => name === chosenName);
	useEffect(() => {
		lastChoice = { type, army: chosenName };
	}, [type, chosenName]);

	// Armies without an answer to the target share a line at the end, unless the player wants to see one of them.
	const without = chosen
		? []
		: armies.filter(({ units }) => units[type].length === 0);
	const isHidden = (army: UnitCardsProps["armies"][number]) =>
		chosen
			? army.name !== chosen.name && army.name !== chosen.partOf
			: without.includes(army);

	/** The lists of a card, of which the one for the chosen type of attack shows. */
	const renderLists = (units: LinkedUnits, isMixed = false) =>
		TYPES.map((listed) => (
			<div key={listed} hidden={listed !== type}>
				{units[listed].length === 0 && (
					<p className="px-2 py-1.5 text-sm leading-4.5 text-muted-foreground">
						None of its own units can do it in five rounds.
					</p>
				)}
				<ol className={cn(isMixed && "sm:columns-2 sm:gap-x-2")}>
					{units[listed].map((unit, place) => (
						<li
							key={unit.href}
							hidden={!isMixed && !chosen && place >= FIRST_SHOWN}
							className="break-inside-avoid"
						>
							<UnitRow
								{...unit}
								army={isMixed ? unit.army : undefined}
								share={(best[listed][0]?.needed ?? 0) / unit.needed}
								isBest={isMixed || place === 0}
							/>
						</li>
					))}
				</ol>
			</div>
		));

	return (
		<div className="mt-8">
			<div className="sticky top-0 z-10 -mx-5 grid grid-cols-2 gap-2 bg-background px-5 py-3 sm:flex">
				<Choice
					label="Type of attack"
					options={TYPES.map((value) => ({
						value,
						label: ATTACK_TYPES[value],
					}))}
					value={type}
					onChange={setType}
					className="h-9 max-[22rem]:*:px-1 sm:w-58"
				/>
				<OptionMenu
					placeholder="Search armies"
					groups={[
						{
							options: [undefined, ...armies].map((army) => ({
								label: army?.name ?? "All armies",
								isSelected: army === chosen,
								onSelect: () => setChosenName(army?.name),
							})),
						},
					]}
				>
					<Button
						variant="secondary"
						aria-label={`Army: ${chosen?.name ?? "All armies"}`}
						className="min-w-0 justify-between sm:w-58"
					>
						<span className="truncate">{chosen?.name ?? "All armies"}</span>
						<ChevronsUpDown className="text-muted-foreground" />
					</Button>
				</OptionMenu>
			</div>
			<ul className={CARD_GRID}>
				<Card
					title={
						<>
							<Trophy className="mr-2 inline size-4 align-[-0.125em] text-primary" />
							Best of all armies
						</>
					}
					className={cn("sm:col-span-2", chosen && "order-last")}
				>
					{renderLists(best, true)}
				</Card>
				{armies.map((army) => (
					<Card
						key={army.name}
						title={army.name}
						note={army.partOf && `And every unit of the ${army.partOf}`}
						isHidden={isHidden(army)}
					>
						{renderLists(army.units)}
					</Card>
				))}
			</ul>
			{without.length > 0 && (
				<p className="mt-3 text-sm text-muted-foreground">
					None of their own units can do it in five rounds:{" "}
					{without.map(({ name }) => name).join(", ")}
				</p>
			)}
		</div>
	);
}

interface CardProps {
	title: ReactNode;
	/** What there is to add below the units. */
	note?: string;
	isHidden?: boolean;
	className?: string;
	children: ReactNode;
}

/** The units of an army, under its name, over the points that they need. */
function Card({
	title,
	note,
	isHidden = false,
	className,
	children,
}: CardProps) {
	return (
		<li
			// The titles of cards next to each other are as high as the highest, so that what's below them starts level.
			className={cn(
				"row-span-2 grid grid-rows-subgrid gap-y-0 rounded-lg bg-muted p-2",
				isHidden && "hidden",
				className,
			)}
		>
			<div className="flex items-baseline justify-between gap-3 px-2 pt-2 pb-1.5">
				<h2 className="min-w-0 leading-tight font-medium">{title}</h2>
				<span className="shrink-0 text-xs text-muted-foreground">
					pts needed
				</span>
			</div>
			<div className="flex flex-col">
				{children}
				{note && (
					<p className="mt-auto px-2 pt-2 pb-1.5 text-xs text-muted-foreground">
						{note}
					</p>
				)}
			</div>
		</li>
	);
}

interface UnitRowProps extends Omit<LinkedUnit, "army"> {
	/** Its army, if the others are of other armies. */
	army?: string;
	/** How far its bar is filled, from 0 to 1: the fewer points it needs, the more. */
	share: number;
	/** Whether it stands out from the others of the list. */
	isBest: boolean;
}

/**
 * A unit with the weapons that do most of the damage and the points that it needs, over a bar that shows how it compares
 * with the best one of all armies. It opens the fight.
 */
function UnitRow({
	names,
	army,
	weapons,
	needed,
	href,
	share,
	isBest,
}: UnitRowProps) {
	const [name, ...characters] = names;
	return (
		<FightLink
			href={href}
			className={cn(
				// The borders keep the backgrounds of rows next to each other apart.
				"group block rounded-md border-y border-transparent bg-clip-padding px-2 py-1.5 text-sm leading-4.5 transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
				!isBest && "text-muted-foreground hover:text-foreground",
			)}
		>
			<span className="flex items-baseline justify-between gap-3">
				<span className="min-w-0 wrap-break-word">
					{name}
					{characters.map((character) => ` + ${character}`)}
				</span>
				<LinkEnd className="shrink-0 font-medium">
					{formatPoints(needed)}
					<span className="sr-only"> points</span>
				</LinkEnd>
			</span>
			<span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
				{army && `${army} · `}
				<ItemList items={weapons} />
			</span>
			<span
				aria-hidden
				className="mt-1.5 block h-0.75 overflow-hidden rounded-full bg-foreground/8"
			>
				<span
					style={{ width: `${Math.round(share * 1000) / 10}%` }}
					className={cn(
						"block h-full rounded-full transition-colors group-hover:bg-primary motion-reduce:transition-none",
						isBest ? "bg-primary" : "bg-primary/60",
					)}
				/>
			</span>
		</FightLink>
	);
}
