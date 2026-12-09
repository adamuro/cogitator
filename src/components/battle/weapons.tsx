"use client";

import { Pencil, Plus } from "lucide-react";
import { type ColorSlots, getColor } from "@/battle/colors";
import { describeEffect } from "@/battle/describe";
import { ATTACK_MODIFIERS } from "@/battle/modifiers";
import type { BattleUnit, BattleWeapon } from "@/battle/types";
import {
	createWeapon,
	getMaxWeaponCount,
	getWeaponCount,
	getWeaponModifiers,
	reorderItems,
	replaceItem,
	setWeaponCount,
	toggleWeaponModifier,
} from "@/battle/unit";
import { AddButton } from "@/components/ui/add-button";
import { OptionMenu } from "@/components/ui/option-menu";
import { SortableList } from "@/components/ui/sortable";
import { Choice } from "@/components/ui/toggle";
import { Stat } from "@/components/ui/value-input";
import {
	formatRoll,
	parseDiceNumber,
	parseNumber,
	parseRoll,
} from "@/lib/parse";
import type { AttackType, WeaponProfile } from "@/simulation/types";
import { ModifierMenu } from "./modifier-menu";
import { ProfileRow } from "./profile-row";

interface WeaponsProps {
	unit: BattleUnit;
	/** The part of the unit that has the weapons: the unit itself or one of its characters. */
	partId: string;
	/** The weapons of the part, of both types. */
	weapons: BattleWeapon[];
	type: AttackType;
	colors: ColorSlots;
	onChange: (unit: BattleUnit) => void;
}

/** The weapons that a part of a unit attacks with, and a menu with the others that it can take. */
export function Weapons({
	unit,
	partId,
	weapons: all,
	type,
	colors,
	onChange,
}: WeaponsProps) {
	const weapons = all.filter((weapon) => weapon.type === type);
	const used = weapons.filter((weapon) => getWeaponCount(unit, weapon) > 0);
	// Weapons that no model has room for aren't offered.
	const unused = weapons.filter(
		(weapon) =>
			!weapon.custom &&
			!used.includes(weapon) &&
			getMaxWeaponCount(unit, weapon) > 0,
	);

	return (
		<div>
			{used.length > 0 && (
				<SortableList
					items={used}
					onSort={(sorted) =>
						onChange({ ...unit, weapons: reorderItems(unit.weapons, sorted) })
					}
					className="-mx-5 divide-y border-y"
				>
					{used.map((weapon) => (
						<WeaponRow
							key={weapon.id}
							// Who has the weapon is clear from where it is.
							name={weapon.name}
							color={getColor(colors, weapon.id)}
							weapon={weapon}
							count={getWeaponCount(unit, weapon)}
							maxCount={getMaxWeaponCount(unit, weapon)}
							onCount={(count) => onChange(setWeaponCount(unit, weapon, count))}
							onChange={(changed) =>
								onChange({
									...unit,
									weapons: replaceItem(unit.weapons, changed),
								})
							}
						/>
					))}
				</SortableList>
			)}
			<OptionMenu
				placeholder="Search weapons"
				groups={[
					{
						options: unused.map((weapon) => ({
							label: weapon.name,
							onSelect: () => onChange(setWeaponCount(unit, weapon, 1)),
						})),
					},
					{
						options: [
							{
								label: "Custom weapon",
								onSelect: () =>
									onChange({
										...unit,
										weapons: [
											...unit.weapons,
											createWeapon(unit, type, partId),
										],
									}),
							},
						],
					},
				]}
			>
				<AddButton className="mt-1 -ml-2.5">Add weapon</AddButton>
			</OptionMenu>
		</div>
	);
}

interface WeaponRowProps {
	name: string;
	color: string;
	weapon: BattleWeapon;
	count: number;
	maxCount: number;
	onCount: (count: number) => void;
	onChange: (weapon: BattleWeapon) => void;
}

function WeaponRow({
	name,
	color,
	weapon,
	count,
	maxCount,
	onCount,
	onChange,
}: WeaponRowProps) {
	const profile = weapon.profiles[weapon.profile];
	if (!profile) return null;

	const modifiers = getWeaponModifiers(weapon);

	return (
		<ProfileRow
			id={weapon.id}
			name={name}
			onRename={
				weapon.custom
					? (changed) => onChange({ ...weapon, name: changed })
					: undefined
			}
			color={color}
			count={count}
			maxCount={maxCount}
			onCount={onCount}
			orderHint="Drag to change which weapon attacks first"
			stats={
				<ProfileStats
					type={weapon.type}
					profile={profile}
					onChange={(changes) =>
						onChange({
							...weapon,
							profiles: weapon.profiles.map((other) =>
								other === profile ? { ...other, ...changes } : other,
							),
						})
					}
				/>
			}
		>
			{weapon.profiles.length > 1 && (
				<Choice
					label={`Profile of ${name}`}
					options={weapon.profiles.map(({ name = "" }, index) => ({
						value: index,
						label: name,
					}))}
					value={weapon.profile}
					onChange={(index) => onChange({ ...weapon, profile: index })}
				/>
			)}
			<ModifierMenu
				groups={ATTACK_MODIFIERS}
				active={modifiers}
				onToggle={(effect) => onChange(toggleWeaponModifier(weapon, effect))}
				withAbilities
			>
				{/* Each ability looks like a modifier that's switched on, so that they're easy to find. */}
				<button
					type="button"
					aria-label={`Change the abilities of ${name}`}
					className="group flex w-full flex-wrap gap-1.5 rounded-md text-left text-sm leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring"
				>
					{modifiers.map((effect) => (
						<span
							key={describeEffect(effect)}
							className="rounded-md bg-selected px-2 py-1 text-selected-foreground"
						>
							{describeEffect(effect)}
						</span>
					))}
					<span className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-muted-foreground transition-colors group-hover:bg-accent group-hover:text-foreground">
						{modifiers.length > 0 ? (
							<Pencil className="size-3.5" />
						) : (
							<>
								<Plus className="size-3.5" />
								Abilities
							</>
						)}
					</span>
				</button>
			</ModifierMenu>
		</ProfileRow>
	);
}

interface ProfileStatsProps {
	type: AttackType;
	profile: WeaponProfile;
	onChange: (changes: Partial<WeaponProfile>) => void;
}

function ProfileStats({ type, profile, onChange }: ProfileStatsProps) {
	const isMelee = type === "melee";
	return (
		<>
			<Stat
				short="A"
				label="Attacks"
				value={profile.attacks}
				parse={parseDiceNumber}
				onChange={(attacks) => onChange({ attacks })}
			/>
			<Stat
				short={isMelee ? "WS" : "BS"}
				label={isMelee ? "Weapon Skill" : "Ballistic Skill"}
				value={formatRoll(profile.skill)}
				parse={parseRoll}
				onChange={(skill) => onChange({ skill })}
			/>
			<Stat
				short="S"
				label="Strength"
				value={profile.strength}
				parse={(text) => parseNumber(text, 1)}
				onChange={(strength) => onChange({ strength })}
			/>
			<Stat
				short="AP"
				label="Armour Penetration"
				value={profile.ap && -profile.ap}
				parse={(text) => parseNumber(text, 0)}
				onChange={(ap) => onChange({ ap })}
			/>
			<Stat
				short="D"
				label="Damage"
				value={profile.damage}
				parse={parseDiceNumber}
				onChange={(damage) => onChange({ damage })}
			/>
		</>
	);
}
