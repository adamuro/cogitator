import { getTotals } from "./dice";
import {
	getAverageHits,
	getChances,
	getDamageChances,
	getOpenFailures,
	getSaveChance,
	getSuffered,
	type ResolvedDefence,
	type ResolvedMortalWounds,
	type ResolvedWeapon,
	reduceDamage,
} from "./resolve";

/** What the defender can still use in the activation. */
export type Resources = Record<
	| "save"
	| "rerollSave"
	| "sixSave"
	| "zeroDamage"
	| "zeroUnsavedDamage"
	| "zeroFirstUnsavedDamage",
	number
>;

/** What the defender chooses when to use. */
export type Choice = Exclude<keyof Resources, "zeroFirstUnsavedDamage">;

/** What is still to come of a weapon's attacks, after the one that the defender decides on. */
export interface Remaining {
	/** Saves still to be rolled, one at a time. */
	saves: number;
	/** Saves that were rolled together and failed, still to be resolved. */
	failed: number;
	/** Devastating Wounds, which the weapon inflicts after its other attacks. */
	mortals: number;
}

/** The chance of each number, from 0 up. */
type Chances = number[];

/** One way in which a weapon's attacks can go. */
interface Outcome {
	chance: number;
	/** The saves that the defender has to roll, or those that failed. */
	attacks: number;
	/** The Devastating Wounds that come after them. */
	mortals: number;
}

/** What one weapon's attacks do to the model. */
interface Threat {
	/** The chance that a save succeeds. */
	save: number;
	/** Whether a die that replaces the save makes it succeed. */
	saveDie: boolean;
	rerollSave: boolean;
	/** The chance that a save succeeds when it's re-rolled. */
	rerolled: number;
	/** The chance that a failed save can be re-rolled, because no other rule has re-rolled it. */
	open: number;
	/** Whether changing a failed save to a 6 makes it succeed. */
	sixSave: boolean;
	zeroDamage: boolean;
	zeroUnsavedDamage: boolean;
	zeroFirstUnsavedDamage: boolean;
	/** The chance of losing each number of wounds to an attack whose save failed. */
	loss: Chances;
	/** The chance of losing each number of wounds to a Devastating Wound. */
	mortalLoss: Chances;
	/** Every way in which the attacks can go before the saves are rolled. */
	saves: Outcome[];
	/** Every way in which they can go once the saves are rolled together. */
	failed: Outcome[];
}

const HARMLESS: Threat = {
	save: 1,
	saveDie: false,
	rerollSave: false,
	rerolled: 1,
	open: 0,
	sixSave: false,
	zeroDamage: false,
	zeroUnsavedDamage: false,
	zeroFirstUnsavedDamage: false,
	loss: [1],
	mortalLoss: [1],
	saves: [{ chance: 1, attacks: 0, mortals: 0 }],
	failed: [{ chance: 1, attacks: 0, mortals: 0 }],
};

const NOTHING: Resources = {
	save: 0,
	rerollSave: 0,
	sixSave: 0,
	zeroDamage: 0,
	zeroUnsavedDamage: 0,
	zeroFirstUnsavedDamage: 0,
};

/** What the defender can use, in the order in which a state counts it. */
export const RULES = Object.keys(NOTHING) as (keyof Resources)[];

/** What the defender can use once a save has failed, so that the attack does nothing. */
export const AFTER_SAVE = [
	"sixSave",
	"zeroUnsavedDamage",
	"zeroDamage",
] as const;

/** Chances this small count as none. */
const NEGLIGIBLE = 1e-12;

/** Whether a rule of the defender applies to the models of a group. */
export function protects(defence: ResolvedDefence, rule: keyof Resources) {
	return rule === "save"
		? Boolean(defence.substitutes.save)
		: defence[rule] > 0;
}

/** Whether the defender's die makes a save against the group succeed. */
export function canReplaceSave({ save, substitutes }: ResolvedDefence) {
	return (substitutes.save?.value ?? 0) >= save.minimum;
}

/** Whether the defender's re-roll can be used for failed saves of the group, some of which would then succeed. */
export function canRerollSave({ save, rerollSave }: ResolvedDefence) {
	return rerollSave > 0 && save.minimum <= 6 && getOpenFailures(save) > 0;
}

/** Whether what the defender can use once a save has failed does anything for the group. */
export function canUseAfterSave(
	defence: ResolvedDefence,
	rule: (typeof AFTER_SAVE)[number],
) {
	return defence[rule] > 0 && (rule !== "sixSave" || defence.save.minimum <= 6);
}

/**
 * The chance that the last model which the defender's rules protect survives the rest of the activation, by the
 * wounds it has left and what it can still use, when the defender always makes the choice that gives it the better
 * chance. Every later attack is taken to be allocated to that model.
 */
export class Survival {
	private readonly threats: Threat[];
	/** The most of each that the model can have. */
	private readonly limits: Resources;
	/** How far apart two states are that differ by one of something. */
	private readonly steps: Resources;
	/** What is left to use in each state. */
	private readonly states: Resources[] = [];
	/** The chance to survive from the start of each weapon on, filled in from the last weapon. */
	private readonly starts: Table[] = [];
	/** The chance to survive once a weapon's other attacks are resolved, by the Devastating Wounds still to come. */
	private readonly afterAttacks: Table[][] = [];
	/**
	 * By the weapon, its Devastating Wounds and whether its saves were rolled, a table for each number of attacks
	 * still to come.
	 */
	private readonly chains = new Map<number, Table[]>();

	/**
	 * @param wounds The Wounds characteristic of the group's models.
	 * @param limits What the defender can use in each activation.
	 */
	constructor(
		weapons: readonly ResolvedWeapon[],
		group: number,
		private readonly wounds: number,
		limits: Resources,
	) {
		const defences = weapons.map(({ defences }) => defences[group]);
		this.threats = weapons.map((weapon) => getThreat(weapon, group));

		const getLimit = (rule: keyof Resources) =>
			defences.some((defence) => defence && protects(defence, rule))
				? limits[rule]
				: 0;
		this.limits = {
			save: getLimit("save"),
			rerollSave: getLimit("rerollSave"),
			sixSave: getLimit("sixSave"),
			zeroDamage: getLimit("zeroDamage"),
			zeroUnsavedDamage: getLimit("zeroUnsavedDamage"),
			zeroFirstUnsavedDamage: getLimit("zeroFirstUnsavedDamage"),
		};
		this.steps = { ...NOTHING };
		let count = 1;
		for (const rule of RULES) {
			this.steps[rule] = count;
			count *= this.limits[rule] + 1;
		}
		for (let state = 0; state < count; state++) {
			const left = { ...NOTHING };
			for (const rule of RULES) {
				left[rule] =
					Math.floor(state / this.steps[rule]) % (this.limits[rule] + 1);
			}
			this.states.push(left);
		}
	}

	/** The chance that the model survives the whole activation, with the wounds it has left before it starts. */
	public getChance(wounds: number, left: Resources): number {
		return this.getStart(0).get(
			Math.min(wounds, this.wounds),
			this.getState(left),
		);
	}

	/**
	 * How much likelier the model is to survive the activation if the defender uses a die or a 6 for this save, or
	 * Damage 0 for this attack, than if it keeps it. It's 0 if that makes no difference.
	 * @param index The weapon's place in the activation.
	 * @param wounds The wounds that the model has left.
	 * @param isMortal Whether the attack is a Devastating Wound, rather than one whose save failed.
	 */
	public getGain(
		index: number,
		choice: Choice,
		wounds: number,
		left: Resources,
		remaining: Remaining,
		isMortal = false,
	): number {
		const threat = this.threats[index];
		const state = this.getState(left);
		if (!threat || this.getLeft(state)[choice] === 0) return 0;

		const rolled = remaining.saves === 0;
		const count = rolled ? remaining.failed : remaining.saves;
		const next = this.getChain(index, remaining.mortals, rolled, count)[count];
		if (!next) return 0;

		const health = Math.min(wounds, this.wounds);
		const after = state - this.steps[choice];
		switch (choice) {
			case "save":
				return (
					next.get(health, after) - this.rollSave(next, threat, health, state)
				);
			case "rerollSave":
				return (
					this.rerollSave(next, threat, health, after) -
					this.sufferFailure(next, threat, health, state)
				);
			case "sixSave":
			case "zeroDamage":
			case "zeroUnsavedDamage": {
				const loss = isMortal ? threat.mortalLoss : threat.loss;
				return (
					next.get(health, after) - sufferDamage(next, loss, health, state)
				);
			}
		}
	}

	/** The chance to survive from the start of a weapon on, before any of its dice are rolled. */
	private getStart(index: number): Table {
		const known = this.starts[index];
		if (known) return known;

		const threat = this.threats[index];
		let start: Table;
		if (!threat) {
			start = this.fill(() => 1);
		} else {
			// Those that the model can't survive, even if the defender re-rolls some of the saves, don't add anything.
			const addChains = (outcomes: Outcome[], rolled: boolean) =>
				outcomes.flatMap(({ chance, attacks, mortals }) => {
					const chain = this.getChain(index, mortals, rolled, attacks);
					return attacks - this.limits.rerollSave < chain.length
						? { chance, attacks, chain }
						: [];
				});
			const together = addChains(threat.failed, true);
			// The defender rolls the saves one at a time while it has a die that it can use for them.
			const inTurn =
				threat.saveDie && this.limits.save > 0
					? addChains(threat.saves, false)
					: [];
			start = this.fill((wounds, state) => {
				let survived = 0;
				if (inTurn.length > 0 && this.getLeft(state).save > 0) {
					for (const { chance, attacks, chain } of inTurn) {
						survived += chance * (chain[attacks]?.get(wounds, state) ?? 0);
					}
					return survived;
				}
				for (const { chance, attacks, chain } of together) {
					survived +=
						chance *
						this.resolveFailures(threat, chain, attacks, wounds, state);
				}
				return survived;
			});
		}
		this.starts[index] = start;
		return start;
	}

	/**
	 * The chance to survive once a weapon's attacks are resolved, apart from its Devastating Wounds.
	 * @param mortals The Devastating Wounds still to come.
	 */
	private getAfterAttacks(index: number, mortals: number): Table {
		const threat = this.threats[index] ?? HARMLESS;
		let tables = this.afterAttacks[index];
		if (!tables) {
			tables = [this.getStart(index + 1)];
			this.afterAttacks[index] = tables;
		}
		extend(tables, mortals, (next) =>
			this.fill((wounds, state) =>
				this.sufferMortal(next, threat, wounds, state),
			),
		);
		return tables[mortals] ?? this.fill(() => 0);
	}

	/**
	 * Tables for each number of a weapon's attacks still to come before its Devastating Wounds, up to the number that
	 * the model can't survive.
	 * @param rolled Whether the attacks are failed saves, or saves still to be rolled one at a time.
	 * @param last The most attacks that a table is needed for.
	 */
	private getChain(
		index: number,
		mortals: number,
		rolled: boolean,
		last: number,
	): Table[] {
		// Weapons never have this many Devastating Wounds.
		const key = (index * 2 + (rolled ? 1 : 0)) * 1_000_000 + mortals;
		let chain = this.chains.get(key);
		if (!chain) {
			chain = [this.getAfterAttacks(index, mortals)];
			this.chains.set(key, chain);
		}

		const threat = this.threats[index] ?? HARMLESS;
		if (rolled) {
			return extend(chain, last, (next) => this.addFailure(next, threat));
		}
		return extend(chain, last, (next, count) =>
			this.addSave(next, threat, (wounds, state) =>
				this.rollTogether(index, mortals, count, wounds, state),
			),
		);
	}

	/** The chance to survive when the defender rolls this many saves of a weapon together. */
	private rollTogether(
		index: number,
		mortals: number,
		count: number,
		wounds: number,
		state: number,
	): number {
		const threat = this.threats[index] ?? HARMLESS;
		const failures = getBinomial(count, 1 - threat.save);
		const chain = this.getChain(index, mortals, true, count);
		let chance = 0;
		for (const [offset, weight] of failures.chances.entries()) {
			const failed = failures.first + offset;
			chance +=
				weight * this.resolveFailures(threat, chain, failed, wounds, state);
		}
		return chance;
	}

	/**
	 * The chance to survive once the defender knows which of the saves that it rolled together failed. It can re-roll
	 * one of them before it resolves them.
	 * @param chain Tables for each number of failed saves.
	 */
	private resolveFailures(
		threat: Threat,
		chain: Table[],
		failed: number,
		wounds: number,
		state: number,
	): number {
		const kept = chain[failed]?.get(wounds, state) ?? 0;
		const canReroll =
			threat.rerollSave && failed > 0 && this.getLeft(state).rerollSave > 0;
		if (!canReroll || wounds === 0) return kept;

		const after = state - this.steps.rerollSave;
		const rerolled =
			threat.rerolled *
				this.resolveFailures(threat, chain, failed - 1, wounds, after) +
			(1 - threat.rerolled) *
				this.resolveFailures(threat, chain, failed, wounds, after);
		const isOpen = 1 - (1 - threat.open) ** failed;
		return kept + isOpen * Math.max(0, rerolled - kept);
	}

	/** One more failed save before what the table is for. */
	private addFailure(next: Table, threat: Threat): Table {
		return this.fill((wounds, state) =>
			this.sufferFailure(next, threat, wounds, state),
		);
	}

	/**
	 * One more save before what the table is for, which the defender can replace with a die before rolling it. Once
	 * the die is used, it rolls the remaining saves together, which only makes a difference when it has a re-roll, a 6
	 * or Damage 0 to choose for them.
	 */
	private addSave(
		next: Table,
		threat: Threat,
		rollTogether: (wounds: number, state: number) => number,
	): Table {
		return this.fill((wounds, state) => {
			const left = this.getLeft(state);
			const hasChoices =
				AFTER_SAVE.some((rule) => threat[rule] && left[rule] > 0) ||
				(threat.rerollSave && left.rerollSave > 0);
			if (left.save === 0 && hasChoices) return rollTogether(wounds, state);

			const rolled = this.rollSave(next, threat, wounds, state);
			return threat.saveDie && left.save > 0
				? Math.max(rolled, next.get(wounds, state - this.steps.save))
				: rolled;
		});
	}

	/** The chance to survive one save, which the defender can re-roll if it fails, and then what the table is for. */
	private rollSave(
		next: Table,
		threat: Threat,
		wounds: number,
		state: number,
	): number {
		let failure = this.sufferFailure(next, threat, wounds, state);
		if (threat.rerollSave && this.getLeft(state).rerollSave > 0) {
			const after = state - this.steps.rerollSave;
			const rerolled = this.rerollSave(next, threat, wounds, after);
			failure += threat.open * Math.max(0, rerolled - failure);
		}
		return threat.save * next.get(wounds, state) + (1 - threat.save) * failure;
	}

	/** The chance to survive a failed save that's re-rolled, and then what the table is for. */
	private rerollSave(
		next: Table,
		threat: Threat,
		wounds: number,
		state: number,
	): number {
		return (
			threat.rerolled * next.get(wounds, state) +
			(1 - threat.rerolled) * this.sufferFailure(next, threat, wounds, state)
		);
	}

	/** The chance to survive an attack whose save failed, and then what the table is for. */
	private sufferFailure(
		next: Table,
		threat: Threat,
		wounds: number,
		state: number,
	): number {
		const left = this.getLeft(state);
		if (threat.zeroFirstUnsavedDamage && left.zeroFirstUnsavedDamage > 0) {
			return next.get(wounds, state - this.steps.zeroFirstUnsavedDamage);
		}

		let best = sufferDamage(next, threat.loss, wounds, state);
		for (const rule of AFTER_SAVE) {
			if (!threat[rule] || left[rule] === 0) continue;
			best = Math.max(best, next.get(wounds, state - this.steps[rule]));
		}
		return best;
	}

	/** The chance to survive a Devastating Wound, and then what the table is for. */
	private sufferMortal(
		next: Table,
		threat: Threat,
		wounds: number,
		state: number,
	): number {
		const suffered = sufferDamage(next, threat.mortalLoss, wounds, state);
		return threat.zeroDamage && this.getLeft(state).zeroDamage > 0
			? Math.max(suffered, next.get(wounds, state - this.steps.zeroDamage))
			: suffered;
	}

	private getState(left: Resources): number {
		return RULES.reduce(
			(state, rule) =>
				state + Math.min(left[rule], this.limits[rule]) * this.steps[rule],
			0,
		);
	}

	private getLeft(state: number): Resources {
		return this.states[state] ?? NOTHING;
	}

	/** A table for every number of wounds that the model can have left, and everything that it can have left to use. */
	private fill(getChance: (wounds: number, state: number) => number): Table {
		const table = new Table(this.states.length, this.wounds);
		for (let wounds = 1; wounds <= this.wounds; wounds++) {
			for (let state = 0; state < this.states.length; state++) {
				table.set(wounds, state, getChance(wounds, state));
			}
		}
		return table;
	}
}

/** The chance to survive, by the wounds that the model has left and what it can still use. A dead model has none. */
class Table {
	private readonly chances: Float64Array;
	private highest = 0;

	constructor(
		private readonly states: number,
		wounds: number,
	) {
		this.chances = new Float64Array((wounds + 1) * states);
	}

	public get(wounds: number, state: number): number {
		return wounds > 0 ? (this.chances[wounds * this.states + state] ?? 0) : 0;
	}

	public set(wounds: number, state: number, chance: number): void {
		this.chances[wounds * this.states + state] = chance;
		if (chance > this.highest) this.highest = chance;
	}

	/** Whether the model dies whatever it has left, so that nothing that comes before can change that. */
	public get isHopeless(): boolean {
		return this.highest < NEGLIGIBLE;
	}
}

/**
 * Adds tables to the list, each one for what comes before the one before it, up to this index or the first one that's
 * hopeless.
 */
function extend(
	tables: Table[],
	last: number,
	addBefore: (next: Table, index: number) => Table,
): Table[] {
	let next = tables.at(-1);
	while (next && !next.isHopeless && tables.length <= last) {
		next = addBefore(next, tables.length);
		tables.push(next);
	}
	return tables;
}

/** The chance to survive losing wounds with these chances, and then what the table is for. */
function sufferDamage(
	next: Table,
	loss: Chances,
	wounds: number,
	state: number,
): number {
	let chance = 0;
	for (let lost = 0; lost < wounds && lost < loss.length; lost++) {
		chance += (loss[lost] ?? 0) * next.get(wounds - lost, state);
	}
	return chance;
}

function getThreat(weapon: ResolvedWeapon, group: number): Threat {
	const defence = weapon.defences[group];
	if (!defence) return HARMLESS;

	const attacks = countAttacks(weapon);
	const damage = getDamageChances(weapon);
	const mortalLoss = getLoss(damage, defence, defence.mortalFeelNoPain);
	if (weapon.mortalWounds) {
		const mortals = countMortalWounds(weapon.mortalWounds, attacks);
		return { ...HARMLESS, mortalLoss, failed: getOutcomes(mortals, 1) };
	}

	const save = getSaveChance(weapon, group);
	const wound = getChances(defence.wound);
	const devastating = weapon.devastatingWounds ? wound.critical : 0;
	const normal = wound.success - devastating;
	const { rolling, lethal } = getAverageHits(weapon);
	/** @param reached The chance that a wound that isn't a Devastating one gets this far. */
	const getWounds = (reached: number) =>
		getOutcomes(
			countHits(weapon, attacks, devastating + normal * reached, reached),
			(rolling * devastating) /
				(rolling * (devastating + normal * reached) + lethal * reached),
		);
	return {
		save,
		saveDie: canReplaceSave(defence),
		rerollSave: canRerollSave(defence),
		rerolled: getChances({ ...defence.save, rerollUpTo: 0 }).success,
		open: save < 1 ? getOpenFailures(defence.save) / (1 - save) : 0,
		sixSave: canUseAfterSave(defence, "sixSave"),
		zeroDamage: canUseAfterSave(defence, "zeroDamage"),
		zeroUnsavedDamage: canUseAfterSave(defence, "zeroUnsavedDamage"),
		zeroFirstUnsavedDamage: defence.zeroFirstUnsavedDamage > 0,
		loss: getLoss(damage, defence, defence.feelNoPain),
		mortalLoss,
		saves: getWounds(1),
		failed: getWounds(1 - save),
	};
}

/**
 * Every way in which a weapon's attacks can go, from the chance of each number of wounds.
 * @param devastating The chance that each of them is a Devastating Wound. It doesn't depend on the others, and is only an
 * average for weapons that also have Lethal Hits, which never are.
 */
function getOutcomes(wounds: Chances, devastating: number): Outcome[] {
	return wounds.flatMap((chance, count) => {
		const { first, chances } = getBinomial(count, devastating);
		return chances.flatMap((weight, offset) => {
			const mortals = first + offset;
			return chance * weight > NEGLIGIBLE
				? { chance: chance * weight, attacks: count - mortals, mortals }
				: [];
		});
	});
}

/** The chance of losing each number of wounds to one attack, once its damage is reduced and after Feel No Pain. */
function getLoss(
	damage: Map<number, number>,
	defence: ResolvedDefence,
	feelNoPain: number,
): Chances {
	const lost = [1 - getSuffered(feelNoPain), getSuffered(feelNoPain)];
	const loss: Chances = [];
	for (const [rolled, chance] of damage) {
		const chances = power(lost, reduceDamage(rolled, defence));
		for (const [wounds, weight] of chances.entries()) {
			loss[wounds] = (loss[wounds] ?? 0) + chance * weight;
		}
	}
	return Array.from(loss, (chance) => chance ?? 0);
}

/**
 * The chance of each number of a weapon's hits that something happens to, from the chance of it for a hit that
 * rolls to wound, and for one that wounds automatically with Lethal Hits.
 * @param attacks The chance of each number of attacks.
 */
function countHits(
	weapon: ResolvedWeapon,
	attacks: Chances,
	chance: number,
	lethalChance: number,
): Chances {
	const woundRoll = [1 - chance, chance];
	const hit = weapon.hit ? getChances(weapon.hit) : { success: 1, critical: 0 };

	let critical = weapon.lethalHits
		? [1 - lethalChance, lethalChance]
		: woundRoll;
	if (weapon.sustainedHits) {
		const extra = mix(getTotals(weapon.sustainedHits), (hits) =>
			power(woundRoll, hits),
		);
		critical = convolve(critical, extra);
	}

	const attack = add(
		scale(woundRoll, hit.success - hit.critical),
		scale(critical, hit.critical),
	);
	attack[0] = (attack[0] ?? 0) + 1 - hit.success;
	return trim(mixPowers(attack, attacks));
}

/**
 * The chance of each number of mortal wounds that a rule inflicts. If it needs a weapon to hit first, it's taken to have.
 * @param dice The chance of each number of dice.
 */
function countMortalWounds(
	{ results, max }: ResolvedMortalWounds,
	dice: Chances,
): Chances {
	const first = results[0]?.roll ?? 7;
	const each = results.reduce(
		(sum, { roll, wounds }, index) => {
			const faces = (results[index + 1]?.roll ?? 7) - roll;
			return add(sum, scale(mix(getTotals(wounds), single), faces / 6));
		},
		[(first - 1) / 6],
	);
	return limit(trim(mixPowers(each, dice)), max);
}

/** Puts every number above the most together with it. */
function limit(chances: Chances, most: number): Chances {
	if (chances.length <= most + 1) return chances;
	const kept = chances.slice(0, most + 1);
	kept[most] = chances.slice(most).reduce((sum, chance) => sum + chance, 0);
	return kept;
}

/** The chance of each number of attacks that a weapon makes. */
function countAttacks({
	count,
	attacks,
	extraAttacks,
}: ResolvedWeapon): Chances {
	let each = mix(getTotals(attacks), (total) => single(Math.max(1, total)));
	for (const extra of extraAttacks) {
		each = convolve(
			each,
			mix(getTotals(extra), (total) => single(Math.max(0, total))),
		);
	}
	return power(each, count);
}

function single(value: number): Chances {
	const chances = Array.from({ length: value + 1 }, () => 0);
	chances[value] = 1;
	return chances;
}

/** Adds up distributions, weighed by the chance of each number they're for. */
function mix(
	weights: Map<number, number>,
	getChances: (value: number) => Chances,
): Chances {
	let total: Chances = [];
	for (const [value, weight] of weights) {
		total = add(total, scale(getChances(value), weight));
	}
	return total;
}

/** The distribution of a sum of a random number of values that are each distributed like the first one. */
function mixPowers(each: Chances, counts: Chances): Chances {
	let total: Chances = scale([1], counts[0] ?? 0);
	let sum: Chances = [1];
	for (let count = 1; count < counts.length; count++) {
		sum = trim(convolve(sum, each), NEGLIGIBLE / counts.length);
		const weight = counts[count] ?? 0;
		if (weight > 0) total = add(total, scale(sum, weight));
	}
	return total;
}

function power(each: Chances, count: number): Chances {
	let sum: Chances = [1];
	for (let i = 0; i < count; i++) sum = convolve(sum, each);
	return sum;
}

/** The distribution of the sum of two values. */
function convolve(first: Chances, second: Chances): Chances {
	const sum = Array.from({ length: first.length + second.length - 1 }, () => 0);
	for (const [a, chanceA] of first.entries()) {
		if (chanceA === 0) continue;
		for (const [b, chanceB] of second.entries()) {
			sum[a + b] = (sum[a + b] ?? 0) + chanceA * chanceB;
		}
	}
	return sum;
}

function add(first: Chances, second: Chances): Chances {
	return Array.from(
		{ length: Math.max(first.length, second.length) },
		(_, value) => (first[value] ?? 0) + (second[value] ?? 0),
	);
}

function scale(chances: Chances, factor: number): Chances {
	return chances.map((chance) => chance * factor);
}

/**
 * The chance of each number of successes out of some rolls that each succeed with the same chance, from the first
 * one that isn't negligible.
 */
function getBinomial(
	rolls: number,
	chance: number,
): { first: number; chances: Chances } {
	if (chance <= 0) return { first: 0, chances: [1] };
	if (chance >= 1) return { first: rolls, chances: [1] };

	const mean = rolls * chance;
	const spread = 10 * Math.sqrt(mean * (1 - chance)) + 1;
	const first = Math.max(0, Math.floor(mean - spread));
	const last = Math.min(rolls, Math.ceil(mean + spread));
	const chances: Chances = [];
	for (let successes = first; successes <= last; successes++) {
		const ways =
			logFactorial(rolls) -
			logFactorial(successes) -
			logFactorial(rolls - successes);
		chances.push(
			Math.exp(
				ways +
					successes * Math.log(chance) +
					(rolls - successes) * Math.log(1 - chance),
			),
		);
	}
	return { first, chances };
}

const LOG_FACTORIALS = [0];

function logFactorial(value: number): number {
	for (let next = LOG_FACTORIALS.length; next <= value; next++) {
		LOG_FACTORIALS.push((LOG_FACTORIALS[next - 1] ?? 0) + Math.log(next));
	}
	return LOG_FACTORIALS[value] ?? 0;
}

/** Leaves out the highest values, as long as their chances add up to something negligible. */
function trim(chances: Chances, negligible = NEGLIGIBLE): Chances {
	let end = chances.length;
	let tail = 0;
	while (end > 1 && tail + (chances[end - 1] ?? 0) < negligible) {
		end--;
		tail += chances[end] ?? 0;
	}
	return end === chances.length ? chances : chances.slice(0, end);
}
