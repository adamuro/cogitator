"use client";

import { formatKeyword } from "@/battle/describe";
import { UNIT_KEYWORDS } from "@/battle/modifiers";
import { getPoints } from "@/battle/points";
import type {
	BattlePart,
	BattleStratagem,
	BattleUnit,
	Side,
} from "@/battle/types";
import { attachUnit, detachUnit, joinUnit } from "@/battle/unit";
import { AddButton } from "@/components/ui/add-button";
import { Button } from "@/components/ui/button";
import { OptionMenu } from "@/components/ui/option-menu";
import { NameInput } from "@/components/ui/value-input";
import { useCatalogue } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";
import {
	ChevronUp,
	ChevronsUpDown,
	PanelLeftClose,
	PanelRightClose,
	Shield,
	Swords,
	Tag,
	X,
} from "lucide-react";
import { DiceMenu } from "./dice-menu";
import { StratagemMenu } from "./stratagems";
import { UnitPicker } from "./unit-picker";

interface UnitHeaderProps {
	side: Side;
	unit: BattleUnit;
	attackType: AttackType;
	/** The stratagem that the unit is targeted with. */
	stratagem: BattleStratagem | null;
	onChange: (unit: BattleUnit) => void;
	onChangeStratagem: (stratagem: BattleStratagem | null) => void;
	/** Hides the panel of the unit. */
	onFold: () => void;
}

/** Shows which unit was chosen, together with its characters, its stratagem and its dice. */
export function UnitHeader({
	side,
	unit,
	attackType,
	stratagem,
	onChange,
	onChangeStratagem,
	onFold,
}: UnitHeaderProps) {
	const [main, ...attached] = unit.parts;
	if (!main) return null;

	const points = getPoints(unit);
	const changeMain = (changes: Partial<BattlePart>) =>
		onChange({ ...unit, parts: [{ ...main, ...changes }, ...attached] });

	return (
		<header className="space-y-2">
			<div className="flex items-center justify-between text-muted-foreground text-sm">
				<h2 className="flex items-center gap-2 font-medium text-foreground">
					<SideIcon side={side} />
					{side === "attacker" ? "Attacker" : "Defender"}
				</h2>
				<div className="flex items-center gap-1">
					{points !== null && `${points} points`}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Hide the ${side}`}
						title={`Hide the ${side}`}
						onClick={onFold}
						// Bigger where the panels fold up into lines, since phones fold them most.
						className="-my-1.5 -mr-2 max-lg:-my-2.5 max-lg:-mr-3 max-lg:size-10"
					>
						<ChevronUp className="lg:hidden" />
						{side === "attacker" ? (
							<PanelLeftClose className="max-lg:hidden" />
						) : (
							<>
								<PanelLeftClose className="wide:hidden max-lg:hidden" />
								<PanelRightClose className="wide:block hidden" />
							</>
						)}
					</Button>
				</div>
			</div>
			{main.custom && (
				<div className="font-medium">
					<NameInput
						label="Name of the unit"
						value={main.name}
						onChange={(name) => changeMain({ name })}
					/>
				</div>
			)}
			<UnitPicker
				title={`Choose the ${side}`}
				army={unit.army}
				onSelect={onChange}
			>
				<button
					type="button"
					className="flex w-full items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2.5 text-left font-medium leading-tight outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
				>
					{main.custom ? "Choose another unit" : main.name}
					<ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
				</button>
			</UnitPicker>
			{attached.map((part) => (
				<div
					key={part.id}
					className="flex items-center justify-between gap-2 rounded-lg bg-muted py-1 pr-1 pl-3 font-medium leading-tight"
				>
					{part.name}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`Remove ${part.name}`}
						onClick={() => onChange(detachUnit(unit, part.id))}
					>
						<X />
					</Button>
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
			<StratagemMenu
				side={side}
				unit={unit}
				attackType={attackType}
				used={stratagem}
				onChange={onChangeStratagem}
			/>
			<DiceMenu
				side={side}
				unit={unit}
				attackType={attackType}
				onChange={onChange}
			/>
		</header>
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
			<Button variant="ghost" size="sm" className="-ml-2.5">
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
			<AddButton className="-ml-2.5">
				{leaders.length > 0 ? "Attach a character" : "Join a unit"}
			</AddButton>
		</OptionMenu>
	);
}
