import type { Activation } from "./activation";
import type { Upcoming } from "./changes";
import {
	type Dice,
	fixed,
	getTotals,
	type Random,
	readD6,
	rollDice,
	rollDie,
} from "./dice";
import type { LimitedChange } from "./effects";
import {
	averageLoss,
	type ResolvedDefence,
	type ResolvedMortalWounds,
	type ResolvedWeapon,
	reduceDamage,
	type SixGain,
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
	const reroll = activation.canChange("limitedReroll")
		? (roll: "attacks" | "hit" | "wound", upcoming: Upcoming, times = 1) =>
				activation.change(
					"limitedReroll",
					weapon,
					roll,
					aimedAt,
					(weapon.defences[aimedAt]?.gains[roll] ?? 0) * times,
					upcoming,
				)
		: undefined;
	const changeToSix = activation.canChange("changeToSix")
		? (roll: "hit" | "wound", result: keyof SixGain, upcoming: Upcoming) =>
				activation.change(
					"changeToSix",
					weapon,
					roll,
					aimedAt,
					weapon.defences[aimedAt]?.sixGains[roll][result] ?? 0,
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
				changeToSix &&
					((result, hits, lethalHits) =>
						changeToSix("hit", result, { hits, wounds: lethalHits })),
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
		changeToSix &&
			((result, wounds, devastating) =>
				changeToSix("wound", result, {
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
 * Rolls to hit for every attack. The attacker can then re-roll those that failed, as one more roll each, and change rolls
 * to a 6 once it's done with that.
 * @param substitute The value of a die that replaces the first roll, or 0.
 * @param reroll Whether the attacker uses one of its limited re-rolls, by what the attacks did so far.
 * @param changeToSix Whether it changes a roll with this result to a 6.
 */
function rollHits(
	{ hit, sustainedHits, lethalHits: isLethal }: ResolvedWeapon,
	attacks: number,
	substitute: number,
	random: Random,
	reroll?: (hits: number, lethalHits: number) => boolean,
	changeToSix?: (
		result: keyof SixGain,
		hits: number,
		lethalHits: number,
	) => boolean,
) {
	if (!hit) return { hits: attacks, lethalHits: 0 };

	let hits = 0;
	let lethalHits = 0;
	let successes = 0;
	let criticals = 0;
	/** Those that can still be re-rolled. */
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
			successes++;
			if (critical) criticals++;
			if (critical && sustainedHits) hits += rollDice(sustainedHits, random);
			if (critical && isLethal) lethalHits++;
			else hits++;
		}
		if (i === rolls - 1 && failed > 0 && reroll?.(hits, lethalHits)) {
			failed--;
			rolls++;
		}
	}

	let missed = attacks - successes;
	let normal = successes - criticals;
	const isCritical = hit.critical <= 6;
	while (
		missed + normal > 0 &&
		changeToSix?.(missed > 0 ? "failure" : "success", hits, lethalHits)
	) {
		if (missed > 0) missed--;
		else {
			normal--;
			hits--;
		}
		if (isCritical && sustainedHits) hits += rollDice(sustainedHits, random);
		if (isCritical && isLethal) lethalHits++;
		else hits++;
	}
	return { hits, lethalHits };
}

/**
 * Rolls to wound for every hit, like rollHits(). Critical wounds are counted apart if they're any different.
 * @param substitute The value of a die that replaces the first roll, or 0.
 * @param reroll Whether the attacker uses one of its limited re-rolls, by what the hits did so far.
 * @param changeToSix Whether it changes a roll with this result to a 6.
 */
function rollWounds(
	{ devastatingWounds, critical: forCriticals }: ResolvedWeapon,
	hits: number,
	defence: ResolvedDefence | undefined,
	substitute: number,
	random: Random,
	reroll?: (wounds: number, devastating: number) => boolean,
	changeToSix?: (
		result: keyof SixGain,
		wounds: number,
		devastating: number,
	) => boolean,
) {
	let wounds = 0;
	let critical = 0;
	let devastating = 0;
	if (!defence) return { wounds, critical, devastating };

	const { wound } = defence;
	let successes = 0;
	let criticals = 0;
	/** Those that can still be re-rolled. */
	let failed = 0;
	for (let i = 0, rolls = hits; i < rolls; i++) {
		let roll = (i === 0 && substitute) || rollDie(6, random);
		if (i < hits && !(i === 0 && substitute)) {
			if (roll <= wound.rerollUpTo) roll = rollDie(6, random);
			else if (roll < wound.minimum) failed++;
		}
		if (roll >= wound.minimum) {
			const isCritical = roll >= wound.critical;
			successes++;
			if (isCritical) criticals++;
			if (devastatingWounds && isCritical) devastating++;
			else if (forCriticals && isCritical) critical++;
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

	let missed = hits - successes;
	let normal = successes - criticals;
	while (
		missed + normal > 0 &&
		changeToSix?.(
			missed > 0 ? "failure" : "success",
			wounds + critical,
			devastating,
		)
	) {
		if (missed > 0) missed--;
		else {
			normal--;
			wounds--;
		}
		// A 6 always is a critical wound.
		if (devastatingWounds) devastating++;
		else if (forCriticals) critical++;
		else wounds++;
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
			if (activation.mayChangeAttack() || activation.canChangeAny) {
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
 * Inflicts the damage of an attack whose save failed, unless a rule of the defender changes the save to a 6 or the damage
 * to 0.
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

	// Most fights have nothing that changes an attack once its save has failed.
	const mayChangeAttack = activation.mayChangeAttack();
	if (
		mayChangeAttack &&
		activation.changeSave(weapon, group, unit, remaining)
	) {
		return;
	}
	result.unsaved++;
	if (
		mayChangeAttack &&
		activation.zeroDamage(weapon, group, unit, remaining)
	) {
		return;
	}

	const die = mayChangeAttack
		? activation.substitute(weapon, "damage", group)
		: 0;
	const { saves, failed, mortals } = remaining;
	const roll = activation.canChangeAny
		? changeDamage(weapon, die, random, {
				group,
				unit,
				activation,
				upcoming: { wounds: saves, unsaved: failed + mortals },
			})
		: rollDamage(weapon, die, random);
	const damage = reduceDamage(roll, defence);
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
		const mayChangeAttack = activation.mayChangeAttack();
		if (
			mayChangeAttack &&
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

		const die = mayChangeAttack
			? activation.substitute(weapon, "damage", group)
			: 0;
		const roll = activation.canChangeAny
			? changeDamage(weapon, die, random, {
					group,
					unit,
					activation,
					upcoming: { unsaved: mortals },
					isMortal: true,
				})
			: rollDamage(weapon, die, random);
		const damage = reduceDamage(roll, defence);
		const inflicted = rollFeelNoPain(damage, defence.mortalFeelNoPain, random);
		const lost = unit.damage(group, inflicted);
		result.damage += lost;
		result.wasted += inflicted - lost;
	}
	return result;
}

/** @param substitute The value of a die that replaces one of the dice, or 0. */
function rollDamage(
	{ damage, rerollDamageUpTo }: ResolvedWeapon,
	substitute: number,
	random: Random,
): number {
	if (substitute) {
		const rest = { ...damage, count: damage.count - 1 };
		return Math.max(
			1,
			readD6(substitute, damage.sides) + rollDice(rest, random),
		);
	}
	const roll = rollDice(damage, random);
	return Math.max(
		1,
		roll <= rerollDamageUpTo ? rollDice(damage, random) : roll,
	);
}

/** What the attacker decides by whether it changes a damage roll. */
interface DamagedModel {
	group: number;
	unit: DefendingUnit;
	activation: Activation;
	/** What's still to come of the weapon's attacks. */
	upcoming: Upcoming;
	/** Whether the attack inflicts mortal wounds. */
	isMortal?: boolean;
}

/**
 * Rolls the damage like rollDamage(), and lets the attacker re-roll the lowest of the dice, or change it to a 6 after
 * that. A roll with a die that replaces one of the dice stays as it is.
 */
function changeDamage(
	weapon: ResolvedWeapon,
	substitute: number,
	random: Random,
	model: DamagedModel,
): number {
	const { damage, rerollDamageUpTo } = weapon;
	if (substitute || damage.count === 0) {
		return rollDamage(weapon, substitute, random);
	}

	const { sides } = damage;
	let roll = rollEach(damage, random);
	const { total, lowest, next } = roll;
	const again = { count: 1, sides, bonus: total - lowest };
	if (total <= rerollDamageUpTo) roll = rollEach(damage, random);
	else if (isWorthChanging("limitedReroll", weapon, model, total, again)) {
		const value = rollDie(sides, random);
		roll = {
			...roll,
			total: again.bonus + value,
			lowest: Math.min(next, value),
		};
	}

	const changed = roll.total - roll.lowest + readD6(6, sides);
	return Math.max(
		1,
		isWorthChanging("changeToSix", weapon, model, roll.total, fixed(changed))
			? changed
			: roll.total,
	);
}

/** Rolls dice, and tells the lowest one and the next one apart from the others. */
function rollEach({ count, sides, bonus }: Dice, random: Random) {
	let total = bonus;
	let lowest = sides;
	let next = sides;
	for (let i = 0; i < count; i++) {
		const value = rollDie(sides, random);
		total += value;
		if (value < lowest) {
			next = lowest;
			lowest = value;
		} else if (value < next) next = value;
	}
	return { total, lowest, next };
}

/**
 * Whether the attacker changes a damage roll in this way, by the wounds that the model has left.
 * @param changed What it would be then.
 */
function isWorthChanging(
	type: LimitedChange,
	weapon: ResolvedWeapon,
	{ group, unit, activation, upcoming, isMortal }: DamagedModel,
	total: number,
	changed: Dice,
): boolean {
	const defence = weapon.defences[group];
	if (!defence || !activation.canChange(type)) return false;

	const wounds = unit.getWoundsLeft(group);
	let gain = -averageLoss(Math.max(1, total), defence, wounds, isMortal);
	for (const [damage, chance] of getTotals(changed)) {
		gain +=
			chance * averageLoss(Math.max(1, damage), defence, wounds, isMortal);
	}
	return activation.change(type, weapon, "damage", group, gain, upcoming);
}

/** Returns the wounds that weren't ignored. */
function rollFeelNoPain(wounds: number, required: number, random: Random) {
	if (required > 6) return wounds;

	let lost = 0;
	for (let i = 0; i < wounds; i++) if (rollDie(6, random) < required) lost++;
	return lost;
}
