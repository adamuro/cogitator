"use client";

import type { ReactNode } from "react";
import type { BattleModel, BattleUnit } from "@/battle/types";
import {
	createModel,
	getMaxModelCount,
	replaceItem,
	setModelCount,
	sortModels,
} from "@/battle/unit";
import { AddButton } from "@/components/ui/add-button";
import { CountInput } from "@/components/ui/count-input";
import { OptionMenu } from "@/components/ui/option-menu";
import { SortableList } from "@/components/ui/sortable";
import { Stat } from "@/components/ui/value-input";
import { formatRoll, parseNumber, parseRoll } from "@/lib/parse";
import { PanelSection } from "./panel-section";
import { ProfileRow } from "./profile-row";

interface ModelsProps {
	unit: BattleUnit;
	onChange: (unit: BattleUnit) => void;
}

/** The models of the defending unit, in the order in which they're lost. */
export function Models({ unit, onChange }: ModelsProps) {
	const present = unit.models.filter(({ count }) => count > 0);
	const missing = unit.models.filter(({ count }) => count === 0);
	const change = (model: BattleModel) =>
		onChange({ ...unit, models: replaceItem(unit.models, model) });

	return (
		<ModelsSection unit={unit}>
			<SortableList
				items={present}
				onSort={(sorted) =>
					onChange({ ...unit, models: sortModels([...sorted, ...missing]) })
				}
				className="-mx-4 divide-y border-y"
			>
				{present.map((model) => (
					<ProfileRow
						key={model.id}
						id={model.id}
						name={model.name}
						onRename={
							model.custom ? (name) => change({ ...model, name }) : undefined
						}
						count={model.count}
						maxCount={getMaxModelCount(model)}
						onCount={(count) => onChange(setModelCount(unit, model, count))}
						stats={<ModelStats model={model} onChange={change} />}
						orderHint="Drag to change which models are lost first"
					/>
				))}
			</SortableList>
			<OptionMenu
				placeholder="Search models"
				groups={[
					{
						options: [
							...missing.map((model) => ({
								label: model.name,
								onSelect: () => change({ ...model, count: 1 }),
							})),
							{
								label: "Custom model",
								onSelect: () =>
									onChange({
										...unit,
										models: sortModels([...unit.models, createModel(unit)]),
									}),
							},
						],
					},
				]}
			>
				<AddButton className="mt-2 -mb-2 -ml-2.5">Add model</AddButton>
			</OptionMenu>
		</ModelsSection>
	);
}

/** The section of a unit's models, which says how many it has while it's closed. */
function ModelsSection({
	unit,
	children,
}: {
	unit: BattleUnit;
	children: ReactNode;
}) {
	return (
		<PanelSection
			id="models"
			title="Models"
			summary={
				unit.models
					.filter(({ count }) => count > 0)
					.map(({ name, count }) => `${count}× ${name}`)
					.join(", ") || "None"
			}
		>
			{children}
		</PanelSection>
	);
}

interface ModelStatsProps {
	model: BattleModel;
	onChange: (model: BattleModel) => void;
}

function ModelStats({ model, onChange }: ModelStatsProps) {
	return (
		<>
			<Stat
				short="T"
				label="Toughness"
				value={model.toughness}
				parse={(text) => parseNumber(text, 1)}
				onChange={(toughness) => onChange({ ...model, toughness })}
			/>
			<Stat
				short="SV"
				label="Save"
				value={formatRoll(model.save)}
				parse={parseRoll}
				onChange={(save = 7) => onChange({ ...model, save })}
			/>
			<Stat
				short="INV"
				label="Invulnerable save"
				value={formatRoll(model.invulnerable)}
				parse={parseRoll}
				onChange={(invulnerable) => onChange({ ...model, invulnerable })}
			/>
			<Stat
				short="FNP"
				label="Feel No Pain"
				value={formatRoll(model.feelNoPain)}
				parse={parseRoll}
				onChange={(feelNoPain) => onChange({ ...model, feelNoPain })}
			/>
			<Stat
				short="W"
				label="Wounds"
				value={model.wounds}
				parse={(text) => parseNumber(text, 1)}
				onChange={(wounds) => onChange({ ...model, wounds })}
			/>
		</>
	);
}

/** Changes the size of the attacking unit, which also changes how many weapons it has. */
export function UnitSize({ unit, onChange }: ModelsProps) {
	const isSingleModel =
		unit.models.reduce((sum, { maxCount }) => sum + maxCount, 0) === 1;
	if (isSingleModel) return null;

	return (
		<ModelsSection unit={unit}>
			<ul className="space-y-1.5">
				{unit.models.map((model) => (
					<li
						key={model.id}
						className="flex items-center justify-between gap-2 text-sm"
					>
						{model.name}
						<CountInput
							label={model.name}
							value={model.count}
							max={getMaxModelCount(model)}
							onChange={(count) => onChange(setModelCount(unit, model, count))}
						/>
					</li>
				))}
			</ul>
		</ModelsSection>
	);
}
