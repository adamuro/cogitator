import { Shield } from "lucide-react";
import {
	describeAttacker,
	getAttackerNames,
	getAttackersPoints,
	getGuards,
} from "@/battle/attackers";
import {
	formatChance,
	formatNumber,
	getOutcomes,
	getRemains,
	type Outcome,
} from "@/battle/outcome";
import { getPoints, getPointsLost } from "@/battle/points";
import type { BattleUnit } from "@/battle/types";
import type { SequenceAnalysis } from "@/hooks/analysis";
import type { SimulationResult } from "@/simulation/types";
import { Card } from "./card";
import type { Part } from "./parts";

/** What stands in for a value that there isn't. */
const NO_VALUE = "–";

interface Column {
	label: string;
	/** A shorter form for phones. */
	short: string;
}

/** Something that an attack does. */
interface AttackColumn extends Column {
	/** @param cost What attacks, or null if that isn't known. */
	getValue: (result: SimulationResult, cost: number | null) => string;
}

interface AttackerTableProps {
	analysis: SequenceAnalysis;
	/** The units that attack, in their order. */
	attackers: Part[];
	defender: BattleUnit;
	outcome: Outcome;
}

/** What each unit does on its own, what's left of the target once it has attacked, and what all of them do. */
export function AttackerTable({
	analysis: { attacks, fights, sequence, alone },
	attackers,
	defender,
	outcome,
}: AttackerTableProps) {
	const { total, after, guarded } = sequence;
	const names = getAttackerNames(attacks, false);
	const guards = getGuards(attacks, fights, guarded);
	const remains = getRemains(after, outcome);
	const points = getAttackersPoints(attacks);
	const attackColumns = getAttackColumns(total, defender);
	const afterColumns: Column[] = [
		{
			label: `${outcome.noun === "model" ? "Models" : "Wounds"} left`,
			short: "Left",
		},
		{ label: "Destroyed", short: "Destr." },
	];
	const columns = attackColumns.length + afterColumns.length;

	return (
		<Card title="Attackers" wide>
			<table className="w-full table-fixed text-right">
				<thead className="border-b text-xs text-muted-foreground sm:text-sm">
					<tr>
						<Group title="On its own" columns={attackColumns.length} />
						<Group title="After it" columns={afterColumns.length} />
					</tr>
					<tr>
						{attackColumns.map((column) => (
							<ColumnHeading key={column.label} {...column} />
						))}
						{afterColumns.map((column) => (
							<ColumnHeading key={column.label} {...column} />
						))}
					</tr>
				</thead>
				{attacks.map((attack, place) => {
					const id = attackers[place]?.id;
					const own = alone[place];
					const cost = attack.attacker && getPoints(attack.attacker);
					return (
						<tbody key={id} className="border-b">
							<Heading
								name={names[place] ?? ""}
								color={attackers[place]?.color}
								details={describeAttacker(attack)}
								guard={guards.get(place)}
								columns={columns}
							/>
							<tr>
								{attackColumns.map(({ label, getValue }) => (
									<Cell key={label}>
										{own ? getValue(own, cost) : NO_VALUE}
									</Cell>
								))}
								<Cell>{formatNumber(remains[place]?.mean ?? 0)}</Cell>
								<Cell>{formatChance(after.destroyed[place] ?? 0)}</Cell>
							</tr>
						</tbody>
					);
				})}
				<tfoot>
					<Heading
						name="All attackers"
						details={points === null ? "" : `${points} points`}
						columns={columns}
					/>
					<tr>
						{attackColumns.map(({ label, getValue }) => (
							<Cell key={label}>{getValue(total, points)}</Cell>
						))}
						{/* What's left after all of them is what's left after the last one. */}
						<td colSpan={afterColumns.length} />
					</tr>
				</tfoot>
			</table>
		</Card>
	);
}

/** What's worth knowing about an attack on this unit: the models slain say nothing about a single one, for example. */
function getAttackColumns(
	total: SimulationResult,
	defender: BattleUnit,
): AttackColumn[] {
	const nouns = getOutcomes(total).map(({ noun }) => noun);
	const columns: AttackColumn[] = [];
	if (nouns.includes("wound")) {
		columns.push({
			label: "Damage",
			short: "Dmg",
			getValue: ({ damage }) => formatNumber(damage.mean),
		});
	}
	if (nouns.includes("model")) {
		columns.push({
			label: "Slain",
			short: "Slain",
			getValue: ({ slain }) => formatNumber(slain.mean),
		});
	}
	columns.push({
		label: "Destroyed",
		short: "Destr.",
		getValue: ({ destroyed }) => formatChance(destroyed),
	});
	if (getPoints(defender) !== null) {
		columns.push({
			label: "Points return",
			short: "Return",
			getValue: (result, cost) => {
				const lost = getPointsLost(defender, result);
				return cost && lost !== null ? formatChance(lost / cost) : NO_VALUE;
			},
		});
	}
	return columns;
}

/** What several columns are about, with a line over all of them. */
function Group({ title, columns }: { title: string; columns: number }) {
	return (
		<th
			colSpan={columns}
			scope="colgroup"
			className="pb-1.5 text-center font-normal not-first:pl-3 sm:not-first:pl-6"
		>
			<span className="block border-b pb-1.5">{title}</span>
		</th>
	);
}

function ColumnHeading({ label, short }: Column) {
	return (
		<th className="pb-1.5 font-normal">
			<abbr title={label} className="no-underline sm:hidden">
				{short}
			</abbr>
			<span className="hidden sm:inline">{label}</span>
		</th>
	);
}

interface HeadingProps {
	name: string;
	/** Missing for all attackers together. */
	color?: string;
	details: string;
	/** The stratagem that the defender uses against this attacker rather than another one. */
	guard?: string;
	/** How many the table has. */
	columns: number;
}

/** The line above the numbers of an attacker. */
function Heading({ name, color, details, guard, columns }: HeadingProps) {
	return (
		<tr>
			<th
				colSpan={columns}
				scope="rowgroup"
				className="pt-3 text-left font-normal"
			>
				{color && (
					<span
						className="mr-2 inline-block size-2.5 rounded-full"
						style={{ backgroundColor: color }}
					/>
				)}
				<span className="font-medium">{name}</span>
				<span className="ml-3 inline-block text-sm text-muted-foreground">
					{details}
				</span>
				{guard && (
					<span
						title={`The defender uses ${guard} against this attacker`}
						className="ml-3 inline-block text-sm text-muted-foreground"
					>
						<Shield className="mr-1.5 inline size-3.5 align-[-0.15em]" />
						{guard}
					</span>
				)}
			</th>
		</tr>
	);
}

/** Phones only have room for small numbers, some of which are as long as ">99%". */
function Cell({ children }: { children: string }) {
	return (
		<td className="pt-1 pb-3 text-sm leading-tight sm:text-base">{children}</td>
	);
}
