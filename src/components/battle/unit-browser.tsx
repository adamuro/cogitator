"use client";

import type { BattleUnit } from "@/battle/types";
import { createCustomUnit, createUnit } from "@/battle/unit";
import {
	canTake,
	getArmies,
	getArmyUnits,
	searchUnits,
} from "@/catalogue/search";
import type { Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Command,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import { useCatalogue } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";
import { Pencil, X } from "lucide-react";
import { type ReactNode, useState } from "react";

/** How many matches from other armies are shown. */
const MAX_OTHERS = 100;

interface UnitBrowserProps {
	/** The army that's open at first. */
	army?: string;
	onSelect: (unit: BattleUnit) => void;
	className?: string;
}

/** Shows every army, every unit of an army, or the results of a search. */
export function UnitBrowser({
	army: initialArmy,
	onSelect,
	className,
}: UnitBrowserProps) {
	const [army, setArmy] = useState(initialArmy);
	const [query, setQuery] = useState("");

	function openArmy(name?: string) {
		setArmy(name);
		setQuery("");
	}

	return (
		<Command
			shouldFilter={false}
			className={cn("rounded-none bg-transparent", className)}
			onKeyDown={({ key }) => {
				if (key === "Backspace" && !query) openArmy();
			}}
		>
			<div className="flex items-center gap-2 border-b p-2">
				{army && (
					<Button
						variant="secondary"
						aria-label={`Leave ${army}`}
						onClick={() => openArmy()}
						className="max-w-[45%]"
					>
						<span className="truncate">{army}</span>
						<X />
					</Button>
				)}
				<div className="flex-1 [&>div]:border-0">
					<CommandInput
						autoFocus
						value={query}
						onValueChange={setQuery}
						placeholder="Search units"
						className="text-base"
					/>
				</div>
				<Button
					variant="ghost"
					aria-label="Create a custom unit"
					onClick={() =>
						onSelect(createCustomUnit(query.trim() || "Custom unit"))
					}
				>
					<Pencil />
					<span className="hidden sm:block">Custom unit</span>
				</Button>
			</div>
			<CommandList className="max-h-none flex-1 p-2">
				<Choices
					query={query.trim()}
					army={army}
					onOpenArmy={openArmy}
					onSelect={(unit) =>
						onSelect(
							createUnit(
								unit,
								army && canTake(army, unit) ? army : unit.faction,
							),
						)
					}
				/>
			</CommandList>
		</Command>
	);
}

interface ChoicesProps {
	query: string;
	army?: string;
	onOpenArmy: (army: string) => void;
	onSelect: (unit: Unit) => void;
}

function Choices({ query, army, onOpenArmy, onSelect }: ChoicesProps) {
	const { data: catalogue, isError } = useCatalogue();
	if (isError) {
		return (
			<Message>
				The unit data couldn't be loaded. Run "npm run update-units" to download
				it, or create a custom unit.
			</Message>
		);
	}
	if (!catalogue) return <Message>Loading units…</Message>;

	const { units } = catalogue;
	if (!query && !army) {
		return (
			<Columns title="Armies" className="[&_[cmdk-group-items]]:gap-2">
				{[...getArmies(units)].map(([name, size]) => (
					<CommandItem
						key={name}
						onSelect={() => onOpenArmy(name)}
						className="mb-2 break-inside-avoid justify-between gap-4 rounded-lg bg-muted px-4 py-4 font-medium text-base"
					>
						{name}
						{/* The name wraps on phones, but not the count. */}
						<span className="shrink-0 font-normal text-muted-foreground text-sm">
							{size} units
						</span>
					</CommandItem>
				))}
			</Columns>
		);
	}

	const groups = query
		? searchUnits(units, query, army)
		: getArmyUnits(units, army ?? "");
	if (groups.length === 0) return <Message>No units found.</Message>;

	return groups.map((group) => {
		// The chosen army is always complete.
		const limit =
			query && group.title !== army ? MAX_OTHERS : group.units.length;
		return (
			<Columns key={group.title} title={group.title}>
				{group.units.slice(0, limit).map((unit) => (
					<UnitItem
						key={unit.id}
						unit={unit}
						withBook={
							group.title !== army &&
							(Boolean(query) || hasNamesake(unit, group.units))
						}
						onSelect={() => onSelect(unit)}
					/>
				))}
				{group.units.length > limit && (
					<p className="px-2 py-1.5 text-muted-foreground text-sm">
						…and {group.units.length - limit} more. Type more to find them.
					</p>
				)}
			</Columns>
		);
	});
}

interface UnitItemProps {
	unit: Unit;
	/** Shows which book it's from. */
	withBook: boolean;
	onSelect: () => void;
}

function UnitItem({ unit, withBook, onSelect }: UnitItemProps) {
	return (
		<CommandItem
			value={unit.id}
			onSelect={onSelect}
			className="break-inside-avoid items-baseline justify-between gap-4"
		>
			<span>
				{unit.name}
				{withBook && (
					<span className="block text-muted-foreground text-xs">
						{unit.faction}
					</span>
				)}
			</span>
			<span className="text-muted-foreground">{unit.points[0]?.cost}</span>
		</CommandItem>
	);
}

/** Some chapters have their own version of a unit. */
function hasNamesake(unit: Unit, units: Unit[]): boolean {
	return units.some((other) => other !== unit && other.name === unit.name);
}

interface ColumnsProps {
	title: string;
	className?: string;
	children: ReactNode;
}

function Columns({ title, className, children }: ColumnsProps) {
	return (
		<CommandGroup
			heading={title}
			className={cn(
				"mb-2 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-items]]:columns-2xs [&_[cmdk-group-items]]:gap-6",
				className,
			)}
		>
			{children}
		</CommandGroup>
	);
}

function Message({ children }: { children: ReactNode }) {
	return (
		<p className="px-4 py-12 text-center text-muted-foreground">{children}</p>
	);
}
