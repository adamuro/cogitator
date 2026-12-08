"use client";

import {
	NEGLIGIBLE_CHANCE,
	formatChance,
	formatMeasure,
	formatNumber,
	formatResult,
} from "@/battle/outcome";
import { Toggle } from "@/components/ui/toggle";
import { cn } from "@/lib/utils";
import { countModels } from "@/simulation/groups";
import { STEPS, type SimulationResult, type Step } from "@/simulation/types";
import { useState } from "react";
import { Card } from "./card";
import { DistributionChart } from "./distribution-chart";
import { type Figure, Figures, getSpread } from "./figures";
import { STEP_LABELS } from "./steps";
import { TableToggle } from "./table-toggle";
import type { WeaponSummary } from "./weapons";

/** What each step counts, such as "models slain". */
const STEP_MEASURES: Record<Step, { noun: string; verb?: string }> = {
	attacks: { noun: "attack" },
	hits: { noun: "hit" },
	wounds: { noun: "wound" },
	unsaved: { noun: "unsaved wound" },
	damage: { noun: "wound", verb: "lost" },
	slain: { noun: "model", verb: "slain" },
};

interface StepCardProps {
	result: SimulationResult;
	weapons: WeaponSummary[];
}

/** The result of each step of the attacks, from all weapons or from one of them. */
export function StepCard({ result, weapons }: StepCardProps) {
	const [step, setStep] = useState<Step>("hits");
	const [weaponId, setWeaponId] = useState<string | null>(null);
	const [isTable, setIsTable] = useState(false);
	// The chosen weapon may have been removed since.
	const weapon = weapons.find(({ id }) => id === weaponId);
	const source = weapon ?? result;
	const distribution = source[step];
	const { noun, verb } = STEP_MEASURES[step];
	const models = countModels(result.groups);

	const figures: Figure[] = getSpread(distribution);
	// Weapons whose target is hardly ever destroyed already don't say so.
	if (weapon && weapon.idle >= NEGLIGIBLE_CHANCE) {
		figures.push({
			label: "target already destroyed",
			value: formatChance(weapon.idle),
			isWide: true,
		});
	}

	/** How a step compares with the one before, such as "74%" and " of attacks", or the damage of each unsaved wound. */
	const describeChange = (each: Step, previous: Step): [string, string] => {
		const { mean } = source[each];
		const before = source[previous].mean;
		if (each === "slain") return [formatChance(mean / models), " of unit"];
		if (before === 0) return ["–", ""];
		if (each === "damage") return [formatNumber(mean / before), " each"];
		return [formatChance(mean / before), ` of ${previous}`];
	};

	return (
		<Card
			title="Weapon results"
			wide
			action={<TableToggle isTable={isTable} onChange={setIsTable} />}
		>
			{weapons.length > 1 && (
				<fieldset className="mb-3 flex flex-wrap gap-1.5">
					<legend className="sr-only">Weapons</legend>
					<Toggle pressed={!weapon} onClick={() => setWeaponId(null)}>
						All weapons
					</Toggle>
					{weapons.map(({ id, name, color }) => (
						<Toggle
							key={id}
							pressed={weapon?.id === id}
							onClick={() => setWeaponId(id)}
							className="flex items-center gap-2"
						>
							<span
								className="size-2 shrink-0 rounded-full"
								style={{ backgroundColor: color }}
							/>
							{name}
						</Toggle>
					))}
				</fieldset>
			)}
			{/* Each step is a button with its average, and how it compares with the step before. */}
			<fieldset className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
				<legend className="sr-only">Step of the attacks</legend>
				{STEPS.map((each, index) => {
					const previous = STEPS[index - 1];
					const [change, meaning] = previous
						? describeChange(each, previous)
						: ["–", ""];
					return (
						<button
							key={each}
							type="button"
							aria-pressed={each === step}
							onClick={() => setStep(each)}
							className="group flex flex-col items-start justify-start rounded-lg bg-muted px-3 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-selected"
						>
							<span className="block text-muted-foreground text-xs group-aria-pressed:text-selected-foreground">
								{STEP_LABELS[each]}
							</span>
							<span className="block font-semibold text-xl leading-tight">
								{formatNumber(source[each].mean)}
							</span>
							<span
								className={cn(
									"block whitespace-nowrap text-muted-foreground text-xs group-aria-pressed:text-selected-foreground",
									!previous && "invisible",
								)}
							>
								{change}
								{/* Phones only have room for the number. */}
								<span className="hidden sm:inline">{meaning}</span>
							</span>
						</button>
					);
				})}
			</fieldset>
			<div className="mt-5">
				<Figures figures={figures} />
			</div>
			<div className="mt-6 flex grow flex-col">
				<DistributionChart
					chances={distribution.chances}
					label={formatMeasure(noun, verb)}
					describe={(count) => formatResult(count, noun, verb)}
					isTable={isTable}
				/>
			</div>
		</Card>
	);
}
