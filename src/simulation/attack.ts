import { type Random, rollDice, rollDie } from "./dice";
import type { Check, ResolvedDefence, ResolvedWeapon } from "./resolve";
import type { DefendingUnit } from "./unit";

export interface AttackResult {
	attacks: number;
	hits: number;
	wounds: number;
	/** Attacks that got past the saves. */
	unsaved: number;
	/** Wounds the unit lost. */
	damage: number;
	/** Damage beyond the last wound of a model. */
	wasted: number;
}

interface AttackTarget {
	unit: DefendingUnit;
	/** The group chosen by a weapon with Precision, or -1. */
	pickedOut: number;
}

/** Resolves every attack made with one weapon, in the order given by the core rules. */
export function attackWith(
	weapon: ResolvedWeapon,
	unit: DefendingUnit,
	random: Random,
): AttackResult {
	const attacks = rollAttacks(weapon, random);
	const { hits, lethalHits } = rollHits(weapon, attacks, random);

	// Wounds are rolled even if the unit is already destroyed, so that the statistics of each weapon
	// don't depend on the weapons before it.
	const defence = weapon.defences[Math.max(0, unit.getToughestGroup())];
	const { wounds, devastating } = rollWounds(weapon, hits, defence, random);

	const target = {
		unit,
		pickedOut: weapon.precision ? unit.getCharacter() : -1,
	};
	const normal = inflictDamage(weapon, wounds + lethalHits, target, random);
	const mortal = inflictMortalWounds(weapon, devastating, target, random);

	return {
		attacks,
		hits: hits + lethalHits,
		wounds: wounds + lethalHits + devastating,
		unsaved: normal.unsaved + mortal.unsaved,
		damage: normal.damage + mortal.damage,
		wasted: normal.wasted + mortal.wasted,
	};
}

function rollAttacks(weapon: ResolvedWeapon, random: Random): number {
	let attacks = 0;
	for (let i = 0; i < weapon.count; i++) {
		attacks += Math.max(1, rollDice(weapon.attacks, random));
		for (const extra of weapon.extraAttacks) attacks += rollDice(extra, random);
	}
	return attacks;
}

function rollHits(weapon: ResolvedWeapon, attacks: number, random: Random) {
	if (!weapon.hit) return { hits: attacks, lethalHits: 0 };

	let hits = 0;
	let lethalHits = 0;
	for (let i = 0; i < attacks; i++) {
		const roll = rollCheck(weapon.hit, random);
		if (roll < weapon.hit.minimum) continue;

		const critical = roll >= weapon.hit.critical;
		if (critical && weapon.sustainedHits) {
			hits += rollDice(weapon.sustainedHits, random);
		}
		if (critical && weapon.lethalHits) lethalHits++;
		else hits++;
	}
	return { hits, lethalHits };
}

function rollWounds(
	weapon: ResolvedWeapon,
	hits: number,
	defence: ResolvedDefence | undefined,
	random: Random,
) {
	let wounds = 0;
	let devastating = 0;
	for (let i = 0; i < hits && defence; i++) {
		const roll = rollCheck(defence.wound, random);
		if (roll < defence.wound.minimum) continue;

		if (weapon.devastatingWounds && roll >= defence.wound.critical) {
			devastating++;
		} else wounds++;
	}
	return { wounds, devastating };
}

/** The defender rolls all saves together and resolves them from the lowest to the highest. */
function inflictDamage(
	weapon: ResolvedWeapon,
	wounds: number,
	{ unit, pickedOut }: AttackTarget,
	random: Random,
) {
	const result = { unsaved: 0, damage: 0, wasted: 0 };
	const first = weapon.defences[unit.getNextGroup(pickedOut)];
	if (!first) return result;

	const saves = [0, 0, 0, 0, 0, 0, 0];
	for (let i = 0; i < wounds; i++) {
		const roll = rollCheck(first.save, random);
		saves[roll] = (saves[roll] ?? 0) + 1;
	}

	for (let roll = 1; roll <= 6; roll++) {
		for (let i = 0; i < (saves[roll] ?? 0); i++) {
			const group = unit.getNextGroup(pickedOut);
			const defence = weapon.defences[group];
			// Once a save succeeds, so do the remaining ones, because they're at least as high.
			if (!defence || roll >= defence.save.minimum) return result;

			const damage = reduceDamage(rollDamage(weapon, random), defence);
			const inflicted = rollFeelNoPain(damage, defence.feelNoPain, random);
			const lost = unit.damage(group, inflicted);
			result.unsaved++;
			result.damage += lost;
			result.wasted += inflicted - lost;
		}
	}
	return result;
}

/** Each critical wound damages one model at most, and can't be saved or reduced. */
function inflictMortalWounds(
	weapon: ResolvedWeapon,
	criticalWounds: number,
	{ unit, pickedOut }: AttackTarget,
	random: Random,
) {
	const result = { unsaved: 0, damage: 0, wasted: 0 };
	for (let i = 0; i < criticalWounds; i++) {
		const group = unit.getNextGroup(pickedOut);
		const defence = weapon.defences[group];
		if (!defence) return result;

		const damage = rollDamage(weapon, random);
		const inflicted = rollFeelNoPain(damage, defence.mortalFeelNoPain, random);
		const lost = unit.damage(group, inflicted);
		result.unsaved++;
		result.damage += lost;
		result.wasted += inflicted - lost;
	}
	return result;
}

/** Returns an unmodified D6 roll, after any re-roll. */
function rollCheck(check: Check, random: Random): number {
	const roll = rollDie(6, random);
	return roll <= check.rerollUpTo ? rollDie(6, random) : roll;
}

function rollDamage(weapon: ResolvedWeapon, random: Random): number {
	const roll = rollDice(weapon.damage, random);
	const isRerolled = roll <= weapon.rerollDamageUpTo;
	return Math.max(1, isRerolled ? rollDice(weapon.damage, random) : roll);
}

function reduceDamage(damage: number, defence: ResolvedDefence): number {
	const halved = defence.halfDamage ? damage / 2 : damage;
	return Math.max(1, Math.ceil(halved - defence.damageReduction));
}

/** Returns the wounds that weren't ignored. */
function rollFeelNoPain(wounds: number, required: number, random: Random) {
	if (required > 6) return wounds;

	let lost = 0;
	for (let i = 0; i < wounds; i++) if (rollDie(6, random) < required) lost++;
	return lost;
}
