"use client";

import { ChevronRight, ChevronsUpDown, Trophy, X } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { ATTACK_TYPES } from "@/battle/describe";
import { formatChance, formatCount } from "@/battle/outcome";
import {
	getAttackingArmy,
	getRankedArmies,
	getRankedBattle,
	type Ranking,
} from "@/battle/ranking";
import type { Battle } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import type { Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { OptionMenu } from "@/components/ui/option-menu";
import { Choice } from "@/components/ui/toggle";
import { useCatalogue } from "@/hooks/catalogue";
import { type RankedArmy, useRanking } from "@/hooks/ranking";

/** What stands in for a value that there isn't. */
const NO_VALUE = "–";

interface BestAttackersProps {
	/** The attack whose attacker the chosen unit takes the place of. */
	attack: Battle;
	/** Called with the attack of the unit that the player chose, with the weapons that it was ranked with. */
	onChoose: (attack: Battle) => void;
}

/** Opens a list of the units of an army, sorted by how few points of them it takes to destroy the defender. */
export function BestAttackers({ attack, onChoose }: BestAttackersProps) {
	const { data: catalogue } = useCatalogue();
	const [isOpen, setIsOpen] = useState(false);
	if (!catalogue || !attack.defender) return null;

	return (
		<Dialog open={isOpen} onOpenChange={setIsOpen}>
			<DialogTrigger asChild>
				<button
					type="button"
					className="flex w-full items-center gap-2.5 rounded-lg bg-muted px-4 py-2.5 text-left leading-tight font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
				>
					<Trophy className="size-4 shrink-0 text-primary" />
					Best attackers
					<ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
				</button>
			</DialogTrigger>
			<DialogContent
				showCloseButton={false}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					if (event.currentTarget instanceof HTMLElement) {
						event.currentTarget.focus();
					}
				}}
				className="flex h-[min(60rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 outline-none sm:max-w-3xl"
			>
				<RankedUnits
					attack={attack}
					target={getUnitName(attack.defender)}
					units={catalogue.units}
					onChoose={(chosen) => {
						onChoose(chosen);
						setIsOpen(false);
					}}
				/>
			</DialogContent>
		</Dialog>
	);
}

interface RankedUnitsProps extends BestAttackersProps {
	/** The name of the defender. */
	target: string;
	/** Every unit of the catalogue. */
	units: Unit[];
}

/** The list, for the army and the type of attack that the player chooses. It starts with those of the attacker. */
function RankedUnits({ attack, target, units, onChoose }: RankedUnitsProps) {
	const armies = useMemo(() => getRankedArmies(units), [units]);
	const [army, setArmy] = useState(() => {
		const own = getAttackingArmy(attack, units);
		return own && armies.includes(own) ? own : undefined;
	});
	const [type, setType] = useState(attack.attackType);
	const battle = useMemo(
		() => (army ? getRankedBattle(attack, units, army, type) : null),
		[attack, units, army, type],
	);
	const { ranked, total, done, isFailed } = useRanking(
		battle,
		units,
		army ?? "",
	);

	return (
		<>
			<div className="space-y-3 border-b px-4 py-3 sm:px-5 sm:py-4">
				<div className="flex items-start justify-between gap-2">
					<div className="space-y-1">
						<DialogTitle className="leading-tight text-balance">
							Best attackers against {target}
						</DialogTitle>
						<DialogDescription>
							Sorted by the points needed to destroy it on average
						</DialogDescription>
					</div>
					<DialogClose asChild>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Close"
							className="-mt-1.5 -mr-2"
						>
							<X />
						</Button>
					</DialogClose>
				</div>
				{/* Each is on a line of its own on phones. */}
				<div className="flex gap-2 max-sm:flex-col">
					<OptionMenu
						placeholder="Search armies"
						groups={[
							{
								options: armies.map((name) => ({
									label: name,
									isSelected: name === army,
									onSelect: () => setArmy(name),
								})),
							},
						]}
					>
						<Button
							variant="secondary"
							aria-label={army ? `Army: ${army}` : undefined}
							className="min-w-0 justify-between sm:flex-1"
						>
							<span className="truncate">{army ?? "Choose an army"}</span>
							<ChevronsUpDown className="text-muted-foreground" />
						</Button>
					</OptionMenu>
					<Choice
						label="Type of attack"
						options={[
							{ value: "ranged", label: ATTACK_TYPES.ranged },
							{ value: "melee", label: ATTACK_TYPES.melee },
						]}
						value={type}
						onChange={setType}
						className="sm:flex-1"
					/>
				</div>
			</div>
			{!battle ? (
				<Message>Choose the army that attacks.</Message>
			) : isFailed ? (
				<Message>The units couldn't be compared.</Message>
			) : !ranked ? (
				<Loading done={done} total={total} />
			) : ranked.rankings.length === 0 ? (
				<Message>
					{`None of these units can hurt it by ${ATTACK_TYPES[type].toLowerCase()}.`}
				</Message>
			) : (
				<div
					// Another list starts at its top.
					key={`${army} ${type}`}
					className="min-h-0 flex-1 overflow-y-auto"
				>
					<ColumnNames />
					<ol className="px-2">
						{ranked.rankings.map((ranking) => (
							<li key={ranking.unit.parts.map(({ id }) => id).join(" ")}>
								<RankedUnit
									ranking={ranking}
									onChoose={() =>
										onChoose({ ...battle, attacker: ranking.unit })
									}
								/>
							</li>
						))}
					</ol>
					<p className="px-4 pt-3 pb-5 text-sm text-muted-foreground sm:px-5">
						{describeLeftOut(ranked)}
					</p>
				</div>
			)}
		</>
	);
}

/** Says which units aren't in the list. */
function describeLeftOut({ harmless, failed }: RankedArmy): string {
	return [
		"Not listed: characters on their own",
		harmless > 0 ? `${formatCount(harmless, "unit")} that can't hurt it` : "",
		failed > 0 ? `${formatCount(failed, "unit")} that can't be simulated` : "",
	]
		.filter(Boolean)
		.join(", ");
}

/** The columns of the list, with shorter names for phones. */
const COLUMNS = [
	{ label: "Points", short: "Pts", title: "What the unit costs" },
	{
		label: "Destroyed",
		short: "Destr.",
		title: "The chance to destroy the target with one attack",
	},
	{
		label: "Needed",
		short: "Needed",
		title: "The points of such units that it takes to destroy the target",
	},
];
const GRID =
	"grid grid-cols-[minmax(0,1fr)_2.25rem_2.75rem_3.25rem] gap-x-3 px-2 sm:grid-cols-[minmax(0,1fr)_4rem_5rem_5rem] sm:gap-x-4 sm:px-3";

function ColumnNames() {
	return (
		<div
			// Each row says what its numbers are.
			aria-hidden
			className="sticky top-0 z-10 border-b bg-card px-2 py-2 text-xs text-muted-foreground sm:text-sm"
		>
			<div className={GRID}>
				<span>Unit</span>
				{COLUMNS.map(({ label, short, title }) => (
					<span key={label} title={title} className="text-right">
						<span className="sm:hidden">{short}</span>
						<span className="max-sm:hidden">{label}</span>
					</span>
				))}
			</div>
		</div>
	);
}

interface RankedUnitProps {
	ranking: Ranking;
	onChoose: () => void;
}

/** A unit, alone or with a character, with its weapons and numbers. Pressing it makes it the attacker. */
function RankedUnit({
	ranking: { unit, weapons, points, needed, destroyed },
	onChoose,
}: RankedUnitProps) {
	return (
		<button
			type="button"
			onClick={onChoose}
			className={`${GRID} w-full items-baseline rounded-lg py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}
		>
			<span className="leading-tight font-medium wrap-break-word">
				{getUnitName(unit)}
			</span>
			{/* On phones, the weapons go below the numbers too. How many there are stays next to the name of the weapon. */}
			<span className="col-span-full row-start-2 mt-1 text-sm leading-snug text-muted-foreground sm:col-span-1">
				{weapons
					.map(({ name, count }) => (count ? `${count}×\u00a0${name}` : name))
					.join(", ")}
			</span>
			<Value label="points">{points === null ? NO_VALUE : `${points}`}</Value>
			<Value label="to destroy the target">{formatChance(destroyed)}</Value>
			<Value label="points needed" isMain>
				{needed === null ? NO_VALUE : formatPoints(needed)}
			</Value>
		</button>
	);
}

/** Points are whole numbers. Of very many, only the size matters, such as "1.2m". */
function formatPoints(points: number): string {
	return points < 100_000
		? Math.round(points).toLocaleString("en-GB")
		: points.toLocaleString("en-GB", { notation: "compact" });
}

interface ValueProps {
	/** What it is, for screen readers. */
	label: string;
	/** Whether the list is sorted by it. */
	isMain?: boolean;
	children: string;
}

function Value({ label, isMain, children }: ValueProps) {
	return (
		<span
			className={`text-right text-sm sm:text-base ${isMain ? "font-medium" : "text-muted-foreground"}`}
		>
			{children}
			<span className="sr-only"> {label}</span>
		</span>
	);
}

/** How far the units are compared, in the place of the list. */
function Loading({ done, total }: { done: number; total: number }) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-sm text-muted-foreground">
			<p>Trying the weapons of every unit…</p>
			<progress value={done} max={total} className="sr-only" />
			<span
				aria-hidden
				className="h-1 w-48 overflow-hidden rounded-full bg-muted"
			>
				<span
					style={{ transform: `scaleX(${total > 0 ? done / total : 0})` }}
					className="block h-full origin-left bg-primary transition-transform duration-200 motion-reduce:transition-none"
				/>
			</span>
		</div>
	);
}

function Message({ children }: { children: ReactNode }) {
	return (
		<p className="flex flex-1 items-center justify-center p-6 text-center text-muted-foreground">
			{children}
		</p>
	);
}
