"use client";

import { ChevronRight, ChevronUp, Info } from "lucide-react";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { getWeaponLines, listWeapons, type WeaponLine } from "@/battle/choices";
import { formatKeyword } from "@/battle/describe";
import type {
	AbilityText,
	ModelProfile,
	Unit,
	Weapon,
	WeaponGroup,
} from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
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

/**
 * Opens the full profile of a datasheet: every characteristic, weapon, ability and keyword. It sits beside the row of
 * the unit or character and is as tall as the row, so that the buttons of a unit and its characters line up.
 */
export function FullProfileButton({ id }: FullProfileButtonProps) {
	const unit = useDatasheets().get(id);
	const prefetch = usePrefetchDetails();
	if (!unit) return null;

	return (
		<Dialog>
			<DialogTrigger asChild>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Full profile of ${unit.name}`}
					title="Full profile"
					className="h-auto w-10 shrink-0 rounded-lg bg-muted hover:bg-accent"
					onPointerEnter={prefetch}
					onFocus={prefetch}
				>
					<Info />
				</Button>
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
	// Without the choices of the wargear options, each weapon is on its own.
	const groups = details?.weapons ?? listWeapons(unit);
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
			{/* The space around the cards is inside, so that their titles stay right at the top while they scroll. */}
			<div ref={scroller} className="overflow-y-auto">
				<div className="space-y-2 p-2 sm:space-y-3 sm:p-3">
					<Section {...section("models", "Models")}>
						<ModelTable models={unit.models} />
					</Section>
					{WEAPON_TABLES.map(({ type, title, skill }) => {
						const own = groups.filter((group) => group.type === type);
						return (
							own.length > 0 && (
								<Section key={type} {...section(type, title)}>
									{isLoaded ? (
										<WeaponTable
											title={title}
											skill={skill}
											unit={unit}
											groups={own}
										/>
									) : (
										loading
									)}
								</Section>
							)
						);
					})}
					<Section {...section("abilities", "Abilities")}>
						{isLoaded ? (
							<Abilities
								abilities={details?.abilities}
								rules={data?.rules ?? {}}
							/>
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
	unit: Unit;
	/** The groups of the weapons of this type. */
	groups: WeaponGroup[];
}

/**
 * The weapons of one type, a group at a time: weapons that the models have with the choices that can replace them,
 * or the choices of an option that lets models take more weapons.
 */
function WeaponTable({ title, skill, unit, groups }: WeaponTableProps) {
	const columns = ["Range", "A", skill, "S", "AP", "D"];
	// The groups don't change while the profile is open, so their places tell them apart.
	const listed = [...groups.entries()].map(([key, group]) => ({
		key,
		lines: getWeaponLines(group, unit),
	}));

	return (
		<StatTable title={title} rowName="Weapon" columns={columns}>
			{listed.map(
				({ key, lines }) =>
					lines.length > 0 && (
						<StatGroup key={key}>
							{lines.map((line) => (
								<WeaponRows key={line.key} line={line} columns={columns} />
							))}
						</StatGroup>
					),
			)}
		</StatTable>
	);
}

interface WeaponRowsProps {
	line: WeaponLine;
	columns: string[];
}

/** A weapon. One with several profiles, such as "Frag" and "Krak", lists them under its name. */
function WeaponRows({ line, columns }: WeaponRowsProps) {
	const { weapon } = line;
	const [first, ...others] = weapon.profiles;
	if (!first) return null;

	if (others.length === 0) {
		return (
			<StatRow
				name={<WeaponName line={line} />}
				note={formatKeywords(first)}
				link={line.link}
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
					<Linked link={line.link}>
						<WeaponName line={line} />
					</Linked>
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
					isLinked={Boolean(line.link)}
				/>
			))}
		</>
	);
}

/** The name of a weapon, with how many of it there are, and who has it or can take it. */
function WeaponName({ line }: { line: WeaponLine }) {
	return (
		<>
			{line.weapon.name}
			{line.count > 1 && (
				<span className="ml-1.5 font-normal text-muted-foreground">
					×{line.count}
				</span>
			)}
			{line.note && (
				<span className="ml-1.5 font-normal text-muted-foreground">
					{line.note}
				</span>
			)}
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
				// Narrower on phones, where the seven of the models fit beside each other.
				"min-w-10 px-1 text-center font-normal whitespace-nowrap sm:min-w-11",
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
	/** A word such as "or" before the name, which says how it goes with the weapons above it. */
	link?: string;
	/** One of the profiles of a weapon, under its name. */
	isProfile?: boolean;
	/** A profile of a weapon with a link before its name. */
	isLinked?: boolean;
}

/** A name, and what's under it, after a word such as "or" that says how it goes with the names above it. */
function Linked({ link, children }: { link?: string; children: ReactNode }) {
	if (!link) return children;
	return (
		<div className="flex items-baseline">
			<span className="w-8 shrink-0 font-normal text-muted-foreground">
				{link}
			</span>
			<div className="min-w-0">{children}</div>
		</div>
	);
}

/**
 * A model or a weapon. On narrow screens its name comes first, on a line of its own, and its characteristics follow
 * under it with their abbreviations. On wider ones the name is next to them.
 */
function StatRow({
	name,
	note,
	link,
	columns,
	values,
	isProfile,
	isLinked,
}: StatRowProps) {
	const label = (
		<Linked link={link}>
			<div className={cn("leading-tight", !isProfile && "font-medium")}>
				{name}
			</div>
			{note && (
				<div className="mt-0.5 text-xs text-muted-foreground">{note}</div>
			)}
		</Linked>
	);
	// Profiles go under the name of their weapon, after the word that links it to the weapons above.
	const indent = isProfile && (isLinked ? "pl-11" : "pl-3");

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

const KINDS: Record<AbilityText["kind"], string> = {
	core: "Core",
	faction: "Faction",
	datasheet: "",
	wargear: "Wargear",
};

interface AbilitiesProps {
	/** Missing if they couldn't be loaded. */
	abilities?: AbilityText[];
	/** The rules that many datasheets share, by their ids. */
	rules: Record<string, string>;
}

function Abilities({ abilities, rules }: AbilitiesProps) {
	if (!abilities) {
		return <p className="text-sm text-muted-foreground">Not available</p>;
	}
	return (
		<div className="-my-2 divide-y">
			{abilities.map((ability) => (
				<Ability
					key={`${ability.kind} ${ability.name}`}
					ability={ability}
					text={ability.text ?? rules[ability.rules ?? ""] ?? ""}
				/>
			))}
		</div>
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

interface AbilityProps {
	ability: AbilityText;
	text: string;
}

/** Core and faction abilities start folded, because players know them and many units have them. */
function Ability({ ability, text }: AbilityProps) {
	const isShared = ability.kind === "core" || ability.kind === "faction";

	return (
		<details open={!isShared} className="group py-2 text-sm">
			<summary className="group/summary flex cursor-pointer list-none items-baseline gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
				<ChevronRight className="size-3.5 shrink-0 translate-y-0.5 self-start text-muted-foreground transition-[rotate,color] group-open:rotate-90 group-hover/summary:text-foreground motion-reduce:transition-none" />
				<span className="min-w-0 flex-1 leading-tight font-medium">
					{ability.name}
				</span>
				<span className="text-xs text-muted-foreground">
					{KINDS[ability.kind]}
				</span>
			</summary>
			<RulesText text={text} />
		</details>
	);
}

/** A line of rules, or a cell of a table, with its place, which tells apart those with the same words. */
interface RulesLine {
	key: number;
	text: string;
}

interface RulesBlock {
	type: "paragraph" | "heading" | "list" | "table";
	/** The place of its first line. */
	key: number;
	lines: RulesLine[];
}

/**
 * Rules as the import writes them: paragraphs, headings in capitals, list items that start with "• ", and rows of
 * tables, with "|" before each cell.
 */
function RulesText({ text }: { text: string }) {
	return (
		<div className="mt-1.5 space-y-1.5 pl-5.5 leading-relaxed text-foreground/85">
			{groupRules(text).map(({ type, key, lines }) =>
				type === "list" ? (
					<ul key={key} className="list-disc space-y-1 pl-4">
						{lines.map((line) => (
							<li key={line.key}>{line.text.slice(2)}</li>
						))}
					</ul>
				) : type === "table" ? (
					<RulesTable key={key} rows={lines} />
				) : type === "heading" ? (
					<p key={key} className="pt-1 text-xs font-medium tracking-wide">
						{lines[0]?.text}
					</p>
				) : (
					<p key={key}>{lines[0]?.text}</p>
				),
			)}
		</div>
	);
}

/** Puts list items that follow each other in a list, and rows of a table in a table. */
function groupRules(text: string): RulesBlock[] {
	const blocks: RulesBlock[] = [];
	for (const [key, line] of text.split("\n").entries()) {
		const type = line.startsWith("• ")
			? "list"
			: line.startsWith("|")
				? "table"
				: isHeading(line)
					? "heading"
					: "paragraph";
		const last = blocks.at(-1);
		if ((type === "list" || type === "table") && last?.type === type) {
			last.lines.push({ key, text: line });
		} else {
			blocks.push({ type, key, lines: [{ key, text: line }] });
		}
	}
	return blocks;
}

/** Rows whose cells are all headings, such as "BATTLE SIZE", head their columns. */
function RulesTable({ rows }: { rows: RulesLine[] }) {
	return (
		<table className="w-full">
			<tbody className="divide-y">
				{rows.map((row) => {
					const cells = row.text
						.slice(1)
						.split("|")
						.map((cell, key) => ({ key, text: cell.trim() }));
					const isHead = cells.every(({ text }) => !text || isHeading(text));
					return (
						<tr key={row.key}>
							{cells.map((cell) =>
								isHead ? (
									<th
										key={cell.key}
										scope="col"
										className="py-1 pr-3 text-left align-bottom text-xs font-medium tracking-wide last:pr-0"
									>
										{cell.text}
									</th>
								) : (
									<td
										key={cell.key}
										className={cn(
											"py-1 pr-3 align-top last:pr-0",
											// Such as the "3-4" of a roll on a table.
											!cell.text.includes(" ") && "whitespace-nowrap",
										)}
									>
										{cell.text}
									</td>
								),
							)}
						</tr>
					);
				})}
			</tbody>
		</table>
	);
}

/** Headings in rules, such as "ASSAULT DOCTRINE", are short and in capitals. */
function isHeading(line: string): boolean {
	return (
		line.length <= 40 && /\p{Lu}/u.test(line) && line === line.toUpperCase()
	);
}
