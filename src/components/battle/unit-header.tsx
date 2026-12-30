"use client";

import {
	ChevronsUpDown,
	ChevronUp,
	PanelLeftClose,
	PanelRightClose,
	Shield,
	Swords,
	Tag,
	X,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatKeyword } from "@/battle/describe";
import { UNIT_KEYWORDS } from "@/battle/modifiers";
import type { RecentUnit } from "@/battle/recent";
import type {
	BattleDetachment,
	BattlePart,
	BattleUnit,
	Side,
} from "@/battle/types";
import { attachUnit, detachUnit, joinUnit } from "@/battle/unit";
import { AddButton } from "@/components/ui/add-button";
import { Button } from "@/components/ui/button";
import { OptionMenu } from "@/components/ui/option-menu";
import { RowButton } from "@/components/ui/row-button";
import { NameInput } from "@/components/ui/value-input";
import { useCatalogue } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";
import { FullProfileButton } from "./full-profile";
import { type SavedFightsProps, SavedUnitsMenu } from "./saved-fights";
import { UnitPicker } from "./unit-picker";

interface UnitHeaderProps {
	side: Side;
	/** What the panel is for, such as "Attacker". */
	title: string;
	/** The name of the unit, or of all of them. */
	name: string;
	/** What they cost, or null if that isn't known. */
	points: number | null;
	/** Whether the player folded the panel away. Smaller screens then show which unit it is in this line. */
	isFolded: boolean;
	/** The id of what folds away under it. */
	details: string;
	onFold: (isFolded: boolean) => void;
}

/**
 * The side of the unit and its points, with the button that folds its panel away. On smaller screens the line stays,
 * the same folded or not, and all of it folds and unfolds the panel.
 */
export function UnitHeader({
	side,
	title,
	name,
	points,
	isFolded,
	details,
	onFold,
}: UnitHeaderProps) {
	const action = `${isFolded ? "Show" : "Hide"} the ${title.toLowerCase()}`;

	return (
		<header className="relative flex items-center justify-between gap-2 text-sm text-muted-foreground">
			<h2 className="flex min-w-0 items-center gap-2 font-medium text-foreground">
				<SideIcon side={side} className="shrink-0" />
				<span className="min-w-0 truncate">
					{isFolded && <span className="sr-only">{title}: </span>}
					{isFolded ? name : title}
				</span>
			</h2>
			<div className="flex shrink-0 items-center gap-1">
				{points !== null && `${points} points`}
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={action}
					title={action}
					aria-expanded={!isFolded}
					aria-controls={details}
					onClick={() => onFold(!isFolded)}
					className={cn(
						// Bigger where the panels fold up into lines, since phones fold them most.
						"-my-1.5 -mr-2 max-lg:-my-2.5 max-lg:-mr-3 max-lg:size-10",
						// There, the whole line can be pressed, up to the edges of the panel.
						"max-lg:after:absolute max-lg:after:-inset-x-5 max-lg:after:-top-5",
						isFolded ? "max-lg:after:-bottom-5" : "max-lg:after:-bottom-2",
					)}
				>
					<ChevronUp
						className={cn(
							"transition-transform duration-300 motion-reduce:transition-none lg:hidden",
							isFolded && "rotate-180",
						)}
					/>
					{side === "attacker" ? (
						<PanelLeftClose className="max-lg:hidden" />
					) : (
						<>
							<PanelLeftClose className="max-lg:hidden wide:hidden" />
							<PanelRightClose className="hidden wide:block" />
						</>
					)}
				</Button>
			</div>
		</header>
	);
}

interface UnitSetupProps {
	side: Side;
	unit: BattleUnit;
	/** The saved units of this side, with everything that was chosen for them. */
	saved: SavedFightsProps & { kind: Side };
	/** The units that the player used last on this side. */
	recent: RecentUnit[];
	/** Called with the changed unit, or another one with the detachments of its list, or those that it had before. */
	onChange: (unit: BattleUnit, detachments?: BattleDetachment[]) => void;
	/** Gets the unit without a character that the player removed. */
	onRemove: (unit: BattleUnit, name: string) => void;
	/** What comes after the unit, such as a button that adds another one. */
	children?: ReactNode;
}

/** Which unit was chosen, with its characters. */
export function UnitSetup({
	side,
	unit,
	saved,
	recent,
	onChange,
	onRemove,
	children,
}: UnitSetupProps) {
	const [main, ...attached] = unit.parts;
	if (!main) return null;

	const changeMain = (changes: Partial<BattlePart>) =>
		onChange({ ...unit, parts: [{ ...main, ...changes }, ...attached] });

	return (
		<div className="space-y-2">
			{main.custom && (
				<div className="px-4 font-medium">
					<NameInput
						label="Name of the unit"
						value={main.name}
						onChange={(name) => changeMain({ name })}
					/>
				</div>
			)}
			<div className="flex gap-1.5">
				<UnitPicker
					title={`Choose the ${side}`}
					side={side}
					army={unit.army}
					chosen={main.custom ? undefined : main.id}
					recent={recent}
					onSelect={onChange}
					onOpenSaved={saved.onOpen}
				>
					<button
						type="button"
						className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg bg-muted py-2.5 pr-3 pl-4 text-left leading-tight font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
					>
						{main.custom ? "Choose another unit" : main.name}
						<ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
					</button>
				</UnitPicker>
				{!main.custom && <FullProfileButton id={main.id} />}
				<SavedUnitsMenu {...saved} />
			</div>
			{attached.map((part) => (
				<div key={part.id} className="flex gap-1.5">
					<div className="min-w-0 flex-1 rounded-lg bg-muted px-4 py-2.5 leading-tight font-medium">
						{part.name}
					</div>
					<FullProfileButton id={part.id} />
					<RowButton
						aria-label={`Remove ${part.name}`}
						title={`Remove ${part.name}`}
						onClick={() => onRemove(detachUnit(unit, part.id), part.name)}
					>
						<X />
					</RowButton>
				</div>
			))}
			{main.custom ? (
				<KeywordMenu
					keywords={main.keywords}
					onChange={(keywords) => changeMain({ keywords })}
				/>
			) : (
				<AttachMenu unit={unit} onChange={onChange} />
			)}
			{children}
		</div>
	);
}

interface SideIconProps {
	side: Side;
	className?: string;
}

/** Swords for the attacker and a shield for the defender. */
export function SideIcon({ side, className }: SideIconProps) {
	return side === "attacker" ? (
		<Swords className={cn("size-4 text-primary", className)} />
	) : (
		<Shield className={cn("size-4", className)} />
	);
}

interface KeywordMenuProps {
	keywords: string[];
	onChange: (keywords: string[]) => void;
}

function KeywordMenu({ keywords, onChange }: KeywordMenuProps) {
	const known = [...new Set([...keywords, ...UNIT_KEYWORDS])];
	const getOption = (keyword: string) => {
		const isSelected = keywords.includes(keyword);
		return {
			label: formatKeyword(keyword),
			isSelected,
			onSelect: () =>
				onChange(
					isSelected
						? keywords.filter((other) => other !== keyword)
						: [...keywords, keyword],
				),
		};
	};

	return (
		<OptionMenu
			multiple
			placeholder="Search or add keywords"
			groups={[{ options: known.map(getOption) }]}
			createOption={(text) => {
				const keyword = text.trim().toUpperCase();
				return keyword && !known.includes(keyword) ? getOption(keyword) : null;
			}}
		>
			<Button variant="ghost" size="sm" className="ml-1.5">
				<Tag />
				{keywords.map(formatKeyword).join(", ") || "Keywords"}
			</Button>
		</OptionMenu>
	);
}

interface AttachMenuProps {
	unit: BattleUnit;
	onChange: (unit: BattleUnit) => void;
}

/** Attaches characters to a unit, or a character to the unit that it leads. */
function AttachMenu({ unit, onChange }: AttachMenuProps) {
	const { data: catalogue } = useCatalogue();
	const units = catalogue?.units ?? [];
	const [main] = unit.parts;
	const datasheet = units.find(({ id }) => id === main?.id);
	if (!datasheet) return null;

	const leaders = units.filter(
		({ id, leads }) =>
			leads.includes(datasheet.id) &&
			!unit.parts.some((part) => part.id === id),
	);
	const followers = units.filter(({ id }) => datasheet.leads.includes(id));
	if (leaders.length + followers.length === 0) return null;

	return (
		<OptionMenu
			placeholder="Search"
			groups={[
				{
					options: leaders.map((leader) => ({
						label: leader.name,
						onSelect: () => onChange(attachUnit(unit, leader)),
					})),
				},
				{
					options: followers.map((follower) => ({
						label: follower.name,
						onSelect: () => onChange(joinUnit(unit, follower)),
					})),
				},
			]}
		>
			<AddButton className="ml-1.5">
				{leaders.length > 0 ? "Attach a character" : "Join a unit"}
			</AddButton>
		</OptionMenu>
	);
}
