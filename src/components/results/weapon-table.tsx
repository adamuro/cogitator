import { describeMortalResults } from "@/battle/describe";
import { formatNumber } from "@/battle/outcome";
import { formatRoll } from "@/lib/parse";
import { resolveWeapon } from "@/simulation/resolve";
import {
	type Distribution,
	type Fight,
	type SimulationResult,
	STEPS,
	type Step,
} from "@/simulation/types";
import { Card } from "./card";
import { STEP_LABELS } from "./steps";
import type { WeaponSummary } from "./weapons";

/** Each step has a column, whose heading has a short form for phones. */
const SHORT_LABELS: Record<Step, string> = {
	attacks: "Att",
	hits: "Hits",
	wounds: "Wnd",
	unsaved: "Unsv",
	damage: "Dmg",
	slain: "Slain",
};

interface WeaponTableProps {
	weapons: WeaponSummary[];
	fight: Fight;
	result: SimulationResult;
}

/** What each weapon does on average, with the standard deviation below. */
export function WeaponTable({ weapons, fight, result }: WeaponTableProps) {
	return (
		<Card title="Weapons" wide>
			<table className="w-full table-fixed text-right">
				<thead className="border-b text-xs text-muted-foreground sm:text-sm">
					<tr>
						{STEPS.map((step) => (
							<th key={step} className="pb-1.5 font-normal">
								<abbr
									title={STEP_LABELS[step]}
									className="no-underline sm:hidden"
								>
									{SHORT_LABELS[step]}
								</abbr>
								<span className="hidden sm:inline">{STEP_LABELS[step]}</span>
							</th>
						))}
					</tr>
				</thead>
				{weapons.map((weapon) => (
					<tbody key={weapon.id} className="border-b">
						<tr>
							<th
								colSpan={STEPS.length}
								scope="rowgroup"
								className="pt-3 text-left font-normal"
							>
								<span
									className="mr-2 inline-block size-2.5 rounded-full"
									style={{ backgroundColor: weapon.color }}
								/>
								<span className="font-medium">
									{!weapon.weapon.mortalWounds && `${weapon.weapon.count}× `}
									{weapon.name}
								</span>
								<span className="ml-3 inline-block text-sm text-muted-foreground">
									{describeRolls(weapon, fight)}
								</span>
							</th>
						</tr>
						<tr>
							{STEPS.map((step) => (
								<Cell key={step} value={weapon[step]} />
							))}
						</tr>
					</tbody>
				))}
				{weapons.length > 1 && (
					<tfoot>
						<tr>
							<th
								colSpan={STEPS.length - 2}
								className="pt-2 text-left align-top font-medium"
							>
								All weapons
							</th>
							<Cell value={result.damage} />
							<Cell value={result.slain} />
						</tr>
					</tfoot>
				)}
			</table>
		</Card>
	);
}

function Cell({ value }: { value: Distribution }) {
	return (
		<td className="pt-1 pb-3 align-top leading-tight">
			{formatNumber(value.mean)}
			{value.deviation >= 0.05 && (
				<span className="block text-xs text-muted-foreground">
					± {formatNumber(value.deviation)}
				</span>
			)}
		</td>
	);
}

/** The rolls that are needed, such as "Hit 3+ · Wound 4+ · Save 5+". */
function describeRolls(
	{ weapon }: WeaponSummary,
	{ attack, target }: Fight,
): string {
	if (weapon.mortalWounds) {
		return describeMortalResults(weapon.mortalWounds.results);
	}
	const { hit, defences } = resolveWeapon(weapon, attack.situation, target);
	const [defence] = defences;
	if (!defence) return "";

	const { wound, save } = defence;
	return [
		hit ? `Hit ${formatRoll(hit.minimum)}` : "Auto hit",
		`Wound ${formatRoll(wound.minimum)}`,
		save.minimum <= 6 ? `Save ${formatRoll(save.minimum)}` : "No save",
	].join(" · ");
}
