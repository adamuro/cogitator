"use client";

import { Ban, ChevronUp, Info } from "lucide-react";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { formatKeyword, sortListedAbilities } from "@/battle/describe";
import type {
	ListedAbility,
	ModelProfile,
	Unit,
	Weapon,
} from "@/catalogue/types";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { RowButton } from "@/components/ui/row-button";
import {
	useDatasheets,
	useDetails,
	usePrefetchDetails,
} from "@/hooks/catalogue";
import { formatRoll } from "@/lib/parse";
import { cn } from "@/lib/utils";
import type { WeaponProfile } from "@/simulation/types";

interface FullProfileButtonProps {
	/** The id of the datasheet. */
	id: string;
}

/** Opens the full profile of a datasheet: every characteristic, weapon, ability and keyword. */
export function FullProfileButton({ id }: FullProfileButtonProps) {
	const unit = useDatasheets().get(id);
	const prefetch = usePrefetchDetails();
	if (!unit) return null;

	return (
		<Dialog>
			<DialogTrigger asChild>
				<RowButton
					aria-label={`Full profile of ${unit.name}`}
					title="Full profile"
					onPointerEnter={prefetch}
					onFocus={prefetch}
				>
					<Info />
				</RowButton>
			</DialogTrigger>
			{/* At the top, so that it only grows and shrinks at the bottom, as parts open and fold. */}
			<DialogContent className="top-[5dvh] flex max-h-[min(60rem,90dvh)] translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl bg-background p-0 sm:max-w-3xl">
				<FullProfile unit={unit} />
			</DialogContent>
		</Dialog>
	);
}

/** The parts of the profile, each on a card of its own. */
type SectionId = "models" | "ranged" | "melee" | "abilities" | "keywords";

/** At first only the models show, and the player opens the parts that they want to see. */
const FIRST_OPEN: Partial<Record<SectionId, boolean>> = { models: true };

const WEAPON_TABLES = [
	{ type: "ranged", title: "Ranged weapons", skill: "BS" },
	{ type: "melee", title: "Melee weapons", skill: "WS" },
] as const;

/**
 * Everything on the datasheet. What only the full profile shows, such as abilities, waits until it has loaded. It
 * starts over each time that it opens.
 */
function FullProfile({ unit }: { unit: Unit }) {
	const { data, isError } = useDetails();
	const isLoaded = data !== undefined || isError;
	const details = data?.units[unit.id];
	const [open, setOpen] = useState(FIRST_OPEN);
	const scroller = useRef<HTMLDivElement>(null);
	const section = (id: SectionId, title: string) => ({
		title,
		isFolded: !open[id],
		scroller,
		onFold: (isFolded: boolean) =>
			setOpen((current) => ({ ...current, [id]: !isFolded })),
	});
	const loading = <p className="text-sm text-muted-foreground">Loading…</p>;

	return (
		<>
			{/* Its sides line up with the titles of the cards. */}
			<DialogHeader className="border-b px-5 pt-5 pb-4 text-left sm:px-7">
				<DialogTitle className="pr-8 leading-tight">{unit.name}</DialogTitle>
				<DialogDescription>
					{[unit.faction, ...unit.points.map(formatPoints)].join(" · ")}
				</DialogDescription>
			</DialogHeader>
			{/*
			 * The space around the cards is inside, so that their titles stay right at the top while they scroll. What only
			 * screen readers read is positioned, and would make the dialog itself scroll if it weren't in here.
			 */}
			<div ref={scroller} className="relative overflow-y-auto">
				<div className="space-y-2 p-2 sm:space-y-3 sm:p-3">
					<Section {...section("models", "Models")}>
						<ModelTable models={unit.models} />
					</Section>
					{WEAPON_TABLES.map(({ type, title, skill }) => {
						const weapons = unit.weapons.filter(
							(weapon) => weapon.type === type,
						);
						return (
							weapons.length > 0 && (
								<Section key={type} {...section(type, title)}>
									<WeaponTable title={title} skill={skill} weapons={weapons} />
								</Section>
							)
						);
					})}
					<Section {...section("abilities", "Abilities")}>
						{isLoaded ? (
							<Abilities unit={unit} abilities={details?.abilities} />
						) : (
							loading
						)}
					</Section>
					<Section {...section("keywords", "Keywords")}>
						{isLoaded ? (
							<Keywords
								keywords={unit.keywords}
								faction={details?.factionKeywords ?? []}
							/>
						) : (
							loading
						)}
					</Section>
				</div>
			</div>
		</>
	);
}

interface SectionProps {
	title: string;
	isFolded: boolean;
	/** What scrolls the cards. */
	scroller: RefObject<HTMLElement | null>;
	onFold: (isFolded: boolean) => void;
	children: ReactNode;
}

/**
 * A card with a part of the profile, which its title folds away. While the player scrolls through a long part, its
 * title stays at the top, where they can fold it.
 */
function Section({
	title,
	isFolded,
	scroller,
	onFold,
	children,
}: SectionProps) {
	const id = useId();
	const card = useRef<HTMLElement>(null);
	const fold = () => {
		const start = card.current?.getBoundingClientRect().top;
		const top = scroller.current?.getBoundingClientRect().top;
		// Folded from its title at the top, the card would be out of sight above. The profile scrolls back to where the
		// card starts, which leaves the title where it was.
		if (!isFolded && start !== undefined && top !== undefined && start < top) {
			scroller.current?.scrollBy({ top: start - top });
		}
		onFold(!isFolded);
	};

	return (
		<section ref={card} className="rounded-xl bg-card">
			{/* As tall as top-11, where the names of the columns under it stay. */}
			<h3
				className={cn(
					"sticky top-0 z-10 bg-card",
					isFolded ? "rounded-xl" : "rounded-t-xl",
				)}
			>
				<button
					type="button"
					aria-expanded={!isFolded}
					aria-controls={id}
					onClick={fold}
					className="group flex w-full items-center justify-between gap-3 rounded-[inherit] px-3 py-3 text-left leading-tight font-semibold transition-colors outline-none hover:bg-foreground/3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-4"
				>
					{title}
					<ChevronUp
						className={cn(
							"size-4 shrink-0 text-muted-foreground transition-transform duration-300 group-hover:text-foreground motion-reduce:transition-none",
							isFolded && "rotate-180",
						)}
					/>
				</button>
			</h3>
			<div
				id={id}
				inert={isFolded}
				className={cn(
					"grid transition-[grid-template-rows] duration-300 ease-in-out motion-reduce:transition-none",
					isFolded ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
				)}
			>
				{/* Clipped, since hidden would make it scroll, and then the names of the columns couldn't stay. */}
				<div className="min-h-0 overflow-y-clip">
					<div className="px-3 pb-3 sm:px-4 sm:pb-4">{children}</div>
				</div>
			</div>
		</section>
	);
}

function formatPoints({ models, cost }: Unit["points"][number]): string {
	return `${models} ${models === 1 ? "model" : "models"}: ${cost} pts`;
}

const MODEL_STATS = ["M", "T", "SV", "W", "LD", "OC"];

function ModelTable({ models }: { models: ModelProfile[] }) {
	const hasInvulnerable = models.some(({ invulnerable }) => invulnerable);
	const columns = hasInvulnerable ? [...MODEL_STATS, "INV"] : MODEL_STATS;
	const notes = [
		...new Set(
			models.flatMap(({ invulnerableNote }) => invulnerableNote ?? []),
		),
	];

	return (
		<>
			<StatTable title="Models" rowName="Model" columns={columns}>
				{models.map((model) => (
					<StatGroup key={model.name}>
						<StatRow
							name={
								<>
									{model.name}
									<span className="ml-1.5 font-normal text-muted-foreground">
										×{formatCount(model)}
									</span>
								</>
							}
							columns={columns}
							values={[
								model.movement ?? "–",
								model.toughness,
								formatRoll(model.save),
								model.wounds,
								model.leadership ?? "–",
								model.objectiveControl ?? "–",
								`${formatRoll(model.invulnerable)}${model.invulnerableNote ? "*" : ""}`,
							]}
						/>
					</StatGroup>
				))}
			</StatTable>
			{notes.map((note) => (
				<p key={note} className="mt-2 text-xs text-muted-foreground">
					* {note}
				</p>
			))}
		</>
	);
}

function formatCount({ count, maxCount }: ModelProfile): string {
	return maxCount > count ? `${count}–${maxCount}` : `${count}`;
}

interface WeaponTableProps {
	title: string;
	/** "BS" or "WS". */
	skill: string;
	weapons: Weapon[];
}

/** Every weapon of one type once, in the order of the datasheet, whether the models have it or can take it. */
function WeaponTable({ title, skill, weapons }: WeaponTableProps) {
	const columns = ["Range", "A", skill, "S", "AP", "D"];

	return (
		<StatTable title={title} rowName="Weapon" columns={columns}>
			{weapons.map((weapon) => (
				<StatGroup key={weapon.name}>
					<WeaponRows weapon={weapon} columns={columns} />
				</StatGroup>
			))}
		</StatTable>
	);
}

interface WeaponRowsProps {
	weapon: Weapon;
	columns: string[];
}

/** A weapon. One with several profiles, such as "Frag" and "Krak", lists them under its name. */
function WeaponRows({ weapon, columns }: WeaponRowsProps) {
	const [first, ...others] = weapon.profiles;
	if (!first) return null;

	if (others.length === 0) {
		return (
			<StatRow
				name={weapon.name}
				note={formatKeywords(first)}
				columns={columns}
				values={getWeaponValues(weapon, first)}
			/>
		);
	}
	return (
		<>
			<tr>
				<th
					colSpan={columns.length + 1}
					className="pt-2.5 text-left leading-tight font-medium sm:pt-2"
				>
					{weapon.name}
				</th>
			</tr>
			{weapon.profiles.map((profile) => (
				<StatRow
					key={profile.name}
					name={profile.name}
					note={formatKeywords(profile)}
					columns={columns}
					values={getWeaponValues(weapon, profile)}
					isProfile
				/>
			))}
		</>
	);
}

function getWeaponValues(weapon: Weapon, profile: WeaponProfile): ReactNode[] {
	const range =
		weapon.type === "melee"
			? "Melee"
			: profile.range
				? `${profile.range}"`
				: "–";
	return [
		range,
		profile.attacks,
		profile.skill ? `${profile.skill}+` : "N/A",
		profile.strength,
		profile.ap ? `-${profile.ap}` : "0",
		profile.damage,
	];
}

function formatKeywords({ keywords }: WeaponProfile): string {
	return keywords.map(formatKeyword).join(", ");
}

interface StatTableProps {
	/** The title of its card, for screen readers. */
	title: string;
	/** What each row is, such as "Model", for screen readers. */
	rowName: string;
	/** The abbreviations of the characteristics, as on datasheets. */
	columns: string[];
	/** A StatGroup for each model or weapon. */
	children: ReactNode;
}

/**
 * A table of characteristics, laid out like on a datasheet. Narrow screens have no room for a column of names, so
 * there each model or weapon has the abbreviations under its name instead of at the top of the table.
 */
function StatTable({ title, rowName, columns, children }: StatTableProps) {
	return (
		<table className="w-full text-sm">
			<caption className="sr-only">{title}</caption>
			<thead className="max-sm:hidden">
				{/* It stays under the title of the card, which is as tall as top-11, while the rows scroll. */}
				<tr className="text-xs text-muted-foreground *:sticky *:top-11 *:bg-card">
					<th scope="col" className="w-full">
						<span className="sr-only">{rowName}</span>
					</th>
					<ColumnNames columns={columns} className="pb-1.5" />
				</tr>
			</thead>
			{children}
		</table>
	);
}

/** The rows of a model or weapon, with a line above them, but for the first one on narrow screens. */
function StatGroup({ children }: { children: ReactNode }) {
	return (
		<tbody className="border-t max-sm:first-of-type:border-t-0">
			{children}
		</tbody>
	);
}

interface ColumnNamesProps {
	columns: string[];
	className: string;
}

/** The abbreviations of the characteristics, as headers of their columns. */
function ColumnNames({ columns, className }: ColumnNamesProps) {
	return columns.map((column) => (
		<th
			key={column}
			scope="col"
			className={cn(
				// Narrower on phones, so that the seven of the models fit beside each other even at 320 pixels. The
				// table is as wide as its card, so they only get this narrow there.
				"min-w-8 px-1 text-center font-normal whitespace-nowrap sm:min-w-11",
				className,
			)}
		>
			{column}
		</th>
	));
}

interface StatRowProps {
	name: ReactNode;
	/** Shown under the name, such as the keywords of a weapon. */
	note?: string;
	columns: string[];
	/** In the order of the columns. */
	values: ReactNode[];
	/** One of the profiles of a weapon, under its name. */
	isProfile?: boolean;
}

/**
 * A model or a weapon. On narrow screens its name comes first, on a line of its own, and its characteristics follow
 * under it with their abbreviations. On wider ones the name is next to them.
 */
function StatRow({ name, note, columns, values, isProfile }: StatRowProps) {
	const label = (
		<>
			<div className={cn("leading-tight", !isProfile && "font-medium")}>
				{name}
			</div>
			{note && (
				<div className="mt-0.5 text-xs text-muted-foreground">{note}</div>
			)}
		</>
	);
	// Profiles go under the name of their weapon.
	const indent = isProfile && "pl-3";

	return (
		<>
			<tr className="sm:hidden">
				<th
					colSpan={columns.length}
					className={cn(
						"text-left font-normal",
						isProfile ? "pt-1.5" : "pt-2.5",
						indent,
					)}
				>
					{label}
				</th>
			</tr>
			<tr className="text-xs text-muted-foreground sm:hidden">
				<ColumnNames columns={columns} className="pt-1.5" />
			</tr>
			<tr>
				<th
					scope="row"
					className={cn(
						"hidden pt-2 pr-3 pb-2 text-left align-baseline font-normal sm:table-cell",
						indent,
					)}
				>
					{label}
				</th>
				{columns.map((column, index) => (
					<td
						key={column}
						className="px-1 pt-0.5 pb-2.5 text-center align-baseline whitespace-nowrap tabular-nums sm:py-2"
					>
						{values[index]}
					</td>
				))}
			</tr>
		</>
	);
}

const KINDS: Record<ListedAbility["kind"], string> = {
	core: "Core",
	faction: "Faction",
	datasheet: "",
	wargear: "Wargear",
};

interface AbilitiesProps {
	unit: Unit;
	/** Missing if they couldn't be loaded. */
	abilities?: ListedAbility[];
}

/**
 * The abilities by their names. Those that count come first, with what the app uses of them in its own words. The others
 * are apart from them, where those that could change a fight stand out.
 */
function Abilities({ unit, abilities }: AbilitiesProps) {
	const id = useId();
	if (!abilities) {
		return <p className="text-sm text-muted-foreground">Not available</p>;
	}
	const { counted, others } = sortListedAbilities(unit, abilities);
	return (
		<>
			{counted.length > 0 && (
				<ul className="divide-y text-sm">
					{counted.map(({ kind, name, description }) => (
						<AbilityRow
							key={`${kind} ${name}`}
							kind={kind}
							className="py-2 first:pt-0"
						>
							<span className="font-medium">{name}</span>
							<p className="mt-1 leading-snug text-muted-foreground">
								{description}
							</p>
						</AbilityRow>
					))}
				</ul>
			)}
			{others.length > 0 && (
				<div
					className={cn(
						"rounded-lg bg-muted px-3 pt-2.5 pb-1.5 text-muted-foreground",
						counted.length > 0 && "mt-2",
					)}
				>
					<h4 id={id} className="mb-1 flex items-center gap-1.5 text-xs">
						<Ban className="size-3" />
						Not counted
					</h4>
					<ul aria-labelledby={id} className="text-sm">
						{others.map(({ kind, name, matters }) => (
							<AbilityRow
								key={`${kind} ${name}`}
								kind={kind}
								className="py-1.5"
							>
								<span className={cn(matters && "font-medium text-foreground")}>
									{name}
								</span>
								{matters && (
									<p className="mt-0.5 text-xs">Could change a fight</p>
								)}
							</AbilityRow>
						))}
					</ul>
				</div>
			)}
			<p
				className={cn(
					"text-xs text-muted-foreground",
					others.length > 0 ? "mt-3" : "border-t pt-2",
				)}
			>
				Only what Cogitator counts is described. The full rules are in the
				codex.
			</p>
		</>
	);
}

interface AbilityRowProps {
	kind: ListedAbility["kind"];
	className: string;
	/** The name, and what there is to say about it. */
	children: ReactNode;
}

function AbilityRow({ kind, className, children }: AbilityRowProps) {
	return (
		<li
			className={cn(
				"flex items-baseline justify-between gap-3 leading-tight",
				className,
			)}
		>
			<div className="min-w-0">{children}</div>
			<span className="shrink-0 text-xs text-muted-foreground">
				{KINDS[kind]}
			</span>
		</li>
	);
}

interface KeywordsProps {
	/** The keywords of the unit, which include the faction keywords. */
	keywords: string[];
	faction: string[];
}

function Keywords({ keywords, faction }: KeywordsProps) {
	const own = keywords.filter((keyword) => !faction.includes(keyword));

	return (
		<div className="space-y-1 text-sm">
			<p>{own.map(formatKeyword).join(", ")}</p>
			{faction.length > 0 && (
				<p>
					<span className="text-muted-foreground">Faction: </span>
					{faction.map(formatKeyword).join(", ")}
				</p>
			)}
		</div>
	);
}
