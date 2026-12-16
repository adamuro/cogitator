import type { Activation } from "./activation";
import {
	type Dice,
	getTotals,
	type Random,
	readD6,
	rollDice,
	rollDie,
} from "./dice";
import type { Upcoming } from "./rerolls";
import {
	averageLoss,
	type ResolvedDefence,
	type ResolvedMortalWounds,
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

/** What a weapon does that doesn't attack. */
const NOTHING: AttackResult = {
	attacks: 0,
	hits: 0,
	wounds: 0,
	unsaved: 0,
	damage: 0,
	wasted: 0,
};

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
	if (!activation.canAttack(weapon)) return NOTHING;

	const target = {
		unit,
		pickedOut: weapon.precision ? unit.getCharacter() : -1,
		activation,
	};
	// Rules can give Precision or a better AP to critical wounds only.
	const forCriticals = weapon.critical ?? weapon;
	const criticalTarget = forCriticals.precision
		? { ...target, pickedOut: unit.getCharacter() }
		: target;
	// The group that the attacks would go to decides whether the attacker uses its dice on this weapon.
	const aimedAt = Math.max(0, unit.getNextGroup(target.pickedOut));
	const reroll = activation.hasRerolls
		? (roll: "attacks" | "hit" | "wound", upcoming: Upcoming, times = 1) =>
				activation.reroll(
					weapon,
					roll,
					aimedAt,
					(weapon.defences[aimedAt]?.gains[roll] ?? 0) * times,
					upcoming,
				)
		: undefined;

	const attacks =
		reroll &&
		weapon.attacks.count > 0 &&
		weapon.attacks.rerollUpTo === undefined
			? rollAttacksAgain(weapon, random, (missing, attacks) =>
					reroll("attacks", { attacks }, missing),
				)
			: rollAttacks(weapon, random);
	const { hits, lethalHits } = weapon.mortalWounds
		? {
				hits: rollMortalWounds(weapon.mortalWounds, attacks, random),
				lethalHits: 0,
			}
		: rollHits(
				weapon,
				attacks,
				weapon.hit ? activation.substitute(weapon, "hit", aimedAt) : 0,
				random,
				reroll &&
					((hits, lethalHits) => reroll("hit", { hits, wounds: lethalHits })),
			);
	if (hits + lethalHits > 0) activation.noteHit(weapon);

	// Wounds are rolled even if the unit is already destroyed, so that the statistics of each weapon
	// don't depend on the weapons before it.
	const defence = weapon.defences[Math.max(0, unit.getToughestGroup())];
	const { wounds, critical, devastating } = rollWounds(
		weapon,
		hits,
		defence,
		hits > 0 ? activation.substitute(weapon, "wound", aimedAt) : 0,
		random,
		reroll &&
			((wounds, devastating) =>
				reroll("wound", {
					wounds: wounds + lethalHits,
					unsaved: devastating,
				})),
	);

	const normal = inflictDamage(
		weapon,
		wounds + lethalHits,
		devastating,
		target,
		random,
	);
	const improved = inflictDamage(
		forCriticals,
		critical,
		devastating,
		criticalTarget,
		random,
	);
	const mortal = inflictMortalWounds(
		forCriticals,
		devastating,
		criticalTarget,
		random,
	);

	return {
		attacks,
		hits: hits + lethalHits,
		wounds: wounds + lethalHits + critical + devastating,
		unsaved: normal.unsaved + improved.unsaved + mortal.unsaved,
		damage: normal.damage + improved.damage + mortal.damage,
		wasted: normal.wasted + improved.wasted + mortal.wasted,
	};
}

/** Rolls the dice of a rule that inflicts mortal wounds. Returns how many it inflicts. */
function rollMortalWounds(
	{ results, max }: ResolvedMortalWounds,
	dice: number,
	random: Random,
): number {
	let inflicted = 0;
	for (let i = 0; i < dice; i++) {
		const rolled = rollDie(6, random);
		let wounds: Dice | undefined;
		for (const result of results) {
			if (rolled >= result.roll) wounds = result.wounds;
		}
		if (wounds) inflicted += rollDice(wounds, random);
	}
	return Math.min(inflicted, max);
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
 * Rolls the number of attacks, of which the attacker can re-roll one dice.
 * @param reroll Whether it re-rolls the dice that's furthest below its average, by how much that is, and the attacks
 * that there are otherwise.
 */
function rollAttacksAgain(
	weapon: ResolvedWeapon,
	random: Random,
	reroll: (missing: number, attacks: number) => boolean,
): number {
	let attacks = 0;
	let missing = 0;
	let lowest = { value: 0, sides: 0 };
	const roll = ({ count, sides, bonus }: Dice) => {
		let total = bonus;
		for (let i = 0; i < count; i++) {
			const value = rollDie(sides, random);
			total += value;
			if ((sides + 1) / 2 - value <= missing) continue;
			missing = (sides + 1) / 2 - value;
			lowest = { value, sides };
		}
		return total;
	};
	for (let i = 0; i < weapon.count; i++) {
		attacks += Math.max(1, roll(weapon.attacks));
		for (const extra of weapon.extraAttacks) attacks += roll(extra);
	}
	return missing > 0 && reroll(missing, attacks)
		? attacks - lowest.value + rollDie(lowest.sides, random)
		: attacks;
}

/**
 * Rolls to hit for every attack. The attacker can then re-roll those that failed, as one more roll each.
 * @param substitute The value of a die that replaces the first roll, or 0.
 * @param reroll Whether the attacker uses one of its limited re-rolls, by what the attacks did so far.
 */
function rollHits(
	{ hit, sustainedHits, lethalHits: isLethal }: ResolvedWeapon,
	attacks: number,
	substitute: number,
	random: Random,
	reroll?: (hits: number, lethalHits: number) => boolean,
) {
	if (!hit) return { hits: attacks, lethalHits: 0 };

	let hits = 0;
	let lethalHits = 0;
	let failed = 0;
	for (let i = 0, rolls = attacks; i < rolls; i++) {
		let roll = (i === 0 && substitute) || rollDie(6, random);
		// A roll can only be re-rolled once, and a die that replaces one can't be.
		if (i < attacks && !(i === 0 && substitute)) {
			if (roll <= hit.rerollUpTo) roll = rollDie(6, random);
			else if (roll < hit.minimum) failed++;
		}
		if (roll >= hit.minimum) {
			const critical = roll >= hit.critical;
			if (critical && sustainedHits) hits += rollDice(sustainedHits, random);
			if (critical && isLethal) lethalHits++;
			else hits++;
		}
		if (i === rolls - 1 && failed > 0 && reroll?.(hits, lethalHits)) {
			failed--;
			rolls++;
		}
	}
	return { hits, lethalHits };
}

/**
 * Rolls to wound for every hit, like rollHits(). Critical wounds are counted apart if they're any different.
 * @param substitute The value of a die that replaces the first roll, or 0.
 * @param reroll Whether the attacker uses one of its limited re-rolls, by what the hits did so far.
 */
function rollWounds(
	{ devastatingWounds, critical: forCriticals }: ResolvedWeapon,
	hits: number,
	defence: ResolvedDefence | undefined,
	substitute: number,
	random: Random,
	reroll?: (wounds: number, devastating: number) => boolean,
) {
	let wounds = 0;
	let critical = 0;
	let devastating = 0;
	if (!defence) return { wounds, critical, devastating };

	const { wound } = defence;
	let failed = 0;
	for (let i = 0, rolls = hits; i < rolls; i++) {
		let roll = (i === 0 && substitute) || rollDie(6, random);
		if (i < hits && !(i === 0 && substitute)) {
			if (roll <= wound.rerollUpTo) roll = rollDie(6, random);
			else if (roll < wound.minimum) failed++;
		}
		if (roll >= wound.minimum) {
			if (devastatingWounds && roll >= wound.critical) devastating++;
			else if (forCriticals && roll >= wound.critical) critical++;
			else wounds++;
		}
		if (
			i === rolls - 1 &&
			failed > 0 &&
			reroll?.(wounds + critical, devastating)
		) {
			failed--;
			rolls++;
		}
	}
	return { wounds, critical, devastating };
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

/**
 * Rolls the saves at once, of which the defender can re-roll one that failed, and resolves them from the lowest to the
 * highest.
 */
function saveTogether(
	weapon: ResolvedWeapon,
	wounds: number,
	mortals: number,
	target: AttackTarget,
	random: Random,
	result: Damage,
) {
	const { unit, pickedOut, activation } = target;
	const first = unit.getNextGroup(pickedOut);
	const save = weapon.defences[first]?.save;
	if (!save) return;

	const saves = [0, 0, 0, 0, 0, 0, 0];
	// Those that the defender can still re-roll, because no other rule has.
	const open = activation.mayRerollSave(weapon) ? [0, 0, 0, 0, 0, 0, 0] : null;
	for (let i = 0; i < wounds; i++) {
		let roll = rollDie(6, random);
		if (roll <= save.rerollUpTo) roll = rollDie(6, random);
		else if (open) open[roll] = (open[roll] ?? 0) + 1;
		saves[roll] = (saves[roll] ?? 0) + 1;
	}
	for (let roll = 1; open && roll < save.minimum; roll++) {
		for (let left = open[roll] ?? 0; left > 0; left--) {
			const failed = countBelow(saves, save.minimum) - 1;
			const remaining = { saves: 0, failed, mortals };
			if (!activation.rerollSave(weapon, first, unit, remaining)) break;
			const again = rollDie(6, random);
			saves[roll] = (saves[roll] ?? 0) - 1;
			saves[again] = (saves[again] ?? 0) + 1;
		}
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
			// Both sides know how many more saves failed when they decide what to do about this one.
			if (activation.mayChangeDamage() || activation.hasRerolls) {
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
		const { minimum, rerollUpTo } = defence.save;
		let roll = activation.replaceSave(weapon, group, unit, remaining);
		if (!roll) {
			roll = rollDie(6, random);
			if (
				roll <= rerollUpTo ||
				(roll < minimum &&
					activation.rerollSave(weapon, group, unit, remaining))
			) {
				roll = rollDie(6, random);
			}
		}
		if (roll < minimum) {
			sufferAttack(weapon, group, target, random, result, remaining);
		}
	}
}

/**
 * Inflicts the damage of an attack whose save failed, unless a rule of the defender changes it to 0.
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
		activation.zeroDamage(weapon, group, unit, remaining)
	) {
		return;
	}

	const die = mayChangeDamage
		? activation.substitute(weapon, "damage", group)
		: 0;
	const { saves, failed, mortals } = remaining;
	const reroll = activation.hasRerolls
		? (rolled: number, again: Dice) =>
				rerollDamage(
					weapon,
					group,
					rolled,
					again,
					{ unit, activation },
					{
						wounds: saves,
						unsaved: failed + mortals,
					},
				)
		: undefined;
	const damage = reduceDamage(rollDamage(weapon, die, random, reroll), defence);
	const inflicted = rollFeelNoPain(damage, defence.feelNoPain, random);
	const lost = unit.damage(group, inflicted);
	result.damage += lost;
	result.wasted += inflicted - lost;
}

/**
 * Each critical wound damages one model at most. Nothing saves it, but what changes the damage of an attack changes it
 * too.
 */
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

		result.unsaved++;
		const mortals = criticalWounds - i - 1;
		const mayChangeDamage = activation.mayChangeDamage();
		if (
			mayChangeDamage &&
			activation.zeroDamage(
				weapon,
				group,
				unit,
				{ saves: 0, failed: 0, mortals },
				true,
			)
		) {
			continue;
		}

		const die = mayChangeDamage
			? activation.substitute(weapon, "damage", group)
			: 0;
		const reroll = activation.hasRerolls
			? (rolled: number, again: Dice) =>
					rerollDamage(
						weapon,
						group,
						rolled,
						again,
						{ unit, activation },
						{ unsaved: mortals },
						true,
					)
			: undefined;
		const damage = reduceDamage(
			rollDamage(weapon, die, random, reroll),
			defence,
		);
		const inflicted = rollFeelNoPain(damage, defence.mortalFeelNoPain, random);
		const lost = unit.damage(group, inflicted);
		result.damage += lost;
		result.wasted += inflicted - lost;
	}
	return result;
}

/**
 * Whether the attacker re-rolls a damage roll with one of its limited re-rolls, by the wounds that the model has left.
 * @param again What it would roll instead.
 * @param isMortal Whether the attack inflicts mortal wounds.
 */
function rerollDamage(
	weapon: ResolvedWeapon,
	group: number,
	rolled: number,
	again: Dice,
	{ unit, activation }: Pick<AttackTarget, "unit" | "activation">,
	upcoming: Upcoming,
	isMortal = false,
): boolean {
	const defence = weapon.defences[group];
	if (!defence) return false;

	const getLoss = (damage: number) =>
		averageLoss(
			Math.max(1, damage),
			defence,
			unit.getWoundsLeft(group),
			isMortal,
		);
	let gain = -getLoss(rolled);
	for (const [damage, chance] of getTotals(again)) {
		gain += chance * getLoss(damage);
	}
	return activation.reroll(weapon, "damage", group, gain, upcoming);
}

/**
 * @param substitute The value of a die that replaces one of the dice, which isn't re-rolled then, or 0.
 * @param reroll Whether the attacker re-rolls the lowest of the dice with one of its limited re-rolls, given the damage
 * and what it would roll instead.
 */
function rollDamage(
	weapon: ResolvedWeapon,
	substitute: number,
	random: Random,
	reroll?: (damage: number, again: Dice) => boolean,
): number {
	const { damage } = weapon;
	if (substitute) {
		const rest = { ...damage, count: damage.count - 1 };
		return Math.max(
			1,
			readD6(substitute, damage.sides) + rollDice(rest, random),
		);
	}

	if (!reroll || damage.count === 0) {
		const roll = rollDice(damage, random);
		return Math.max(
			1,
			roll <= weapon.rerollDamageUpTo ? rollDice(damage, random) : roll,
		);
	}

	let roll = damage.bonus;
	let lowest = damage.sides;
	for (let i = 0; i < damage.count; i++) {
		const value = rollDie(damage.sides, random);
		roll += value;
		lowest = Math.min(lowest, value);
	}
	const again = { count: 1, sides: damage.sides, bonus: roll - lowest };
	if (roll <= weapon.rerollDamageUpTo) roll = rollDice(damage, random);
	else if (reroll(roll, again)) roll = rollDice(again, random);
	return Math.max(1, roll);
}

/** Returns the wounds that weren't ignored. */
function rollFeelNoPain(wounds: number, required: number, random: Random) {
	if (required > 6) return wounds;

	let lost = 0;
	for (let i = 0; i < wounds; i++) if (rollDie(6, random) < required) lost++;
	return lost;
}
