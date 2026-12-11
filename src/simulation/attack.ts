import type { Activation } from "./activation";
import { type Random, readD6, rollDice, rollDie } from "./dice";
import {
	type Check,
	type ResolvedDefence,
	type ResolvedWeapon,
	reduceDamage,
} from "./resolve";
import type { Remaining } from "./survival";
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

/** What the attacks of one weapon did after they wounded. */
type Damage = Pick<AttackResult, "unsaved" | "damage" | "wasted">;

interface AttackTarget {
	unit: DefendingUnit;
	/** The group chosen by a weapon with Precision, or -1. */
	pickedOut: number;
	/** What either side can still use only a few times. */
	activation: Activation;
}

/** Resolves every attack made with one weapon, in the order given by the core rules. */
export function attackWith(
	weapon: ResolvedWeapon,
	unit: DefendingUnit,
	activation: Activation,
	random: Random,
): AttackResult {
	const target = {
		unit,
		pickedOut: weapon.precision ? unit.getCharacter() : -1,
		activation,
	};
	// The group that the attacks would go to decides whether the attacker uses its dice on this weapon.
	const aimedAt = Math.max(0, unit.getNextGroup(target.pickedOut));

	const attacks = rollAttacks(weapon, random);
	const { hits, lethalHits } = rollHits(
		weapon,
		attacks,
		weapon.hit ? activation.substitute(weapon, "hit", aimedAt) : 0,
		random,
		activation.hasRerolls
			? () => activation.reroll(weapon, "hit", aimedAt)
			: undefined,
	);

	// Wounds are rolled even if the unit is already destroyed, so that the statistics of each weapon
	// don't depend on the weapons before it.
	const defence = weapon.defences[Math.max(0, unit.getToughestGroup())];
	const { wounds, devastating } = rollWounds(
		weapon,
		hits,
		defence,
		hits > 0 ? activation.substitute(weapon, "wound", aimedAt) : 0,
		random,
		activation.hasRerolls
			? () => activation.reroll(weapon, "wound", aimedAt)
			: undefined,
	);

	const normal = inflictDamage(
		weapon,
		wounds + lethalHits,
		devastating,
		target,
		random,
	);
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

/**
 * @param substitute The value of a die that replaces the first roll, or 0.
 * @param reroll Whether the attacker re-rolls a failed roll with one of its limited re-rolls.
 */
function rollHits(
	weapon: ResolvedWeapon,
	attacks: number,
	substitute: number,
	random: Random,
	reroll?: () => boolean,
) {
	if (!weapon.hit) return { hits: attacks, lethalHits: 0 };

	let hits = 0;
	let lethalHits = 0;
	for (let i = 0; i < attacks; i++) {
		const roll =
			(i === 0 && substitute) || rollCheck(weapon.hit, random, reroll);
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

/**
 * @param substitute The value of a die that replaces the first roll, or 0.
 * @param reroll Whether the attacker re-rolls a failed roll with one of its limited re-rolls.
 */
function rollWounds(
	weapon: ResolvedWeapon,
	hits: number,
	defence: ResolvedDefence | undefined,
	substitute: number,
	random: Random,
	reroll?: () => boolean,
) {
	let wounds = 0;
	let devastating = 0;
	for (let i = 0; i < hits && defence; i++) {
		const roll =
			(i === 0 && substitute) || rollCheck(defence.wound, random, reroll);
		if (roll < defence.wound.minimum) continue;

		if (weapon.devastatingWounds && roll >= defence.wound.critical) {
			devastating++;
		} else wounds++;
	}
	return { wounds, devastating };
}

/**
 * The defender rolls all saves together, unless it has a die that it can use for one of them. It decides on that
 * before each roll, so then it rolls them one at a time.
 * @param mortals The Devastating Wounds that the weapon inflicts afterwards.
 */
function inflictDamage(
	weapon: ResolvedWeapon,
	wounds: number,
	mortals: number,
	target: AttackTarget,
	random: Random,
): Damage {
	const result = { unsaved: 0, damage: 0, wasted: 0 };
	if (wounds === 0) return result;

	if (target.activation.mayReplaceSave(weapon)) {
		saveInTurn(weapon, wounds, mortals, target, random, result);
	} else {
		saveTogether(weapon, wounds, mortals, target, random, result);
	}
	return result;
}

/** Rolls the saves at once and resolves them from the lowest to the highest. */
function saveTogether(
	weapon: ResolvedWeapon,
	wounds: number,
	mortals: number,
	target: AttackTarget,
	random: Random,
	result: Damage,
) {
	const { unit, pickedOut, activation } = target;
	const first = weapon.defences[unit.getNextGroup(pickedOut)];
	if (!first) return;

	const saves = [0, 0, 0, 0, 0, 0, 0];
	for (let i = 0; i < wounds; i++) {
		const roll = rollCheck(first.save, random);
		saves[roll] = (saves[roll] ?? 0) + 1;
	}

	const remaining = { saves: 0, failed: 0, mortals };
	let resolved = 0;
	for (let roll = 1; roll <= 6; roll++) {
		for (let i = 0; i < (saves[roll] ?? 0); i++) {
			const group = unit.getNextGroup(pickedOut);
			const defence = weapon.defences[group];
			// Once a save succeeds, so do the remaining ones, because they're at least as high.
			if (!defence || roll >= defence.save.minimum) return;

			resolved++;
			// The defender knows how many more saves failed when it decides what to do about this one.
			if (activation.mayChangeDamage()) {
				remaining.failed = Math.max(
					0,
					countBelow(saves, defence.save.minimum) - resolved,
				);
			}
			sufferAttack(weapon, group, target, random, result, remaining);
		}
	}
}

/** How many of the rolls are below a number. */
function countBelow(rolls: number[], value: number): number {
	let count = 0;
	for (let roll = 1; roll < value; roll++) count += rolls[roll] ?? 0;
	return count;
}

/**
 * Allocates each attack and rolls its save in turn, unless the defender uses a die for it. Once it can't, it rolls
 * the remaining saves together.
 */
function saveInTurn(
	weapon: ResolvedWeapon,
	wounds: number,
	mortals: number,
	target: AttackTarget,
	random: Random,
	result: Damage,
) {
	const { unit, pickedOut, activation } = target;
	const remaining = { saves: 0, failed: 0, mortals };
	for (let i = 0; i < wounds; i++) {
		if (!activation.mayReplaceSave(weapon)) {
			saveTogether(weapon, wounds - i, mortals, target, random, result);
			return;
		}
		const group = unit.getNextGroup(pickedOut);
		const defence = weapon.defences[group];
		if (!defence) return;

		remaining.saves = wounds - i - 1;
		const roll =
			activation.replaceSave(weapon, group, unit, remaining) ||
			rollCheck(defence.save, random);
		if (roll < defence.save.minimum) {
			sufferAttack(weapon, group, target, random, result, remaining);
		}
	}
}

/**
 * Inflicts the damage of an attack whose save failed, unless the defender changes it to 0.
 * @param remaining What is still to come of the weapon's attacks.
 */
function sufferAttack(
	weapon: ResolvedWeapon,
	group: number,
	{ unit, activation }: AttackTarget,
	random: Random,
	result: Damage,
	remaining: Remaining,
) {
	const defence = weapon.defences[group];
	if (!defence) return;

	result.unsaved++;
	// Most fights have nothing that changes the damage of an attack once its save has failed.
	const mayChangeDamage = activation.mayChangeDamage();
	if (
		mayChangeDamage &&
		activation.zeroUnsavedDamage(weapon, group, unit, remaining)
	) {
		return;
	}

	const die = mayChangeDamage
		? activation.substitute(weapon, "damage", group)
		: 0;
	// A low roll is only worth re-rolling if it doesn't destroy the model anyway.
	const reroll = activation.hasRerolls
		? (rolled: number) =>
				reduceDamage(rolled, defence) < unit.getWoundsLeft(group) &&
				activation.reroll(weapon, "damage", group)
		: undefined;
	const damage = reduceDamage(rollDamage(weapon, die, random, reroll), defence);
	const inflicted = rollFeelNoPain(damage, defence.feelNoPain, random);
	const lost = unit.damage(group, inflicted);
	result.damage += lost;
	result.wasted += inflicted - lost;
}

/** Each critical wound damages one model at most, and can't be saved or reduced. */
function inflictMortalWounds(
	weapon: ResolvedWeapon,
	criticalWounds: number,
	{ unit, pickedOut, activation }: AttackTarget,
	random: Random,
) {
	const result = { unsaved: 0, damage: 0, wasted: 0 };
	for (let i = 0; i < criticalWounds; i++) {
		const group = unit.getNextGroup(pickedOut);
		const defence = weapon.defences[group];
		if (!defence) return result;

		const die = activation.substitute(weapon, "damage", group);
		const reroll = activation.hasRerolls
			? (rolled: number) =>
					rolled < unit.getWoundsLeft(group) &&
					activation.reroll(weapon, "damage", group)
			: undefined;
		const damage = rollDamage(weapon, die, random, reroll);
		const inflicted = rollFeelNoPain(damage, defence.mortalFeelNoPain, random);
		const lost = unit.damage(group, inflicted);
		result.unsaved++;
		result.damage += lost;
		result.wasted += inflicted - lost;
	}
	return result;
}

/**
 * Returns an unmodified D6 roll, after any re-roll. A roll can only be re-rolled once.
 * @param reroll Whether the attacker re-rolls a failed roll with one of its limited re-rolls.
 */
function rollCheck(
	check: Check,
	random: Random,
	reroll?: () => boolean,
): number {
	const roll = rollDie(6, random);
	if (roll <= check.rerollUpTo) return rollDie(6, random);
	return roll < check.minimum && reroll?.() ? rollDie(6, random) : roll;
}

/**
 * @param substitute The value of a die that replaces one of the dice, which isn't re-rolled then, or 0.
 * @param reroll Whether the attacker re-rolls a low roll, given the damage, with one of its limited re-rolls.
 */
function rollDamage(
	weapon: ResolvedWeapon,
	substitute: number,
	random: Random,
	reroll?: (damage: number) => boolean,
): number {
	const { damage } = weapon;
	if (substitute) {
		const rest = { ...damage, count: damage.count - 1 };
		return Math.max(
			1,
			readD6(substitute, damage.sides) + rollDice(rest, random),
		);
	}

	const roll = rollDice(damage, random);
	const isRerolled =
		roll <= weapon.rerollDamageUpTo ||
		(roll <= weapon.lowDamage && reroll?.(Math.max(1, roll)) === true);
	return Math.max(1, isRerolled ? rollDice(damage, random) : roll);
}

/** Returns the wounds that weren't ignored. */
function rollFeelNoPain(wounds: number, required: number, random: Random) {
	if (required > 6) return wounds;

	let lost = 0;
	for (let i = 0; i < wounds; i++) if (rollDie(6, random) < required) lost++;
	return lost;
}
