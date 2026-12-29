import { averageDice, type Dice, getTotals, readD6 } from "./dice";
import type { LimitedChange, LimitedRoll } from "./effects";
import {
	averageLoss,
	getAverageHits,
	getChances,
	getOpenFailures,
	getSaveChance,
	type ResolvedDefence,
	type ResolvedWeapon,
} from "./resolve";

/** What is still to come of a weapon's attacks, which each count for the roll that they're up to. */
export interface Upcoming {
	/** Attacks that still have to hit. */
	attacks?: number;
	/** Hits that still have to wound. */
	hits?: number;
	/** Wounds that the target still has to save. */
	wounds?: number;
	/** Attacks that got past the saves, whose damage is still to be rolled. */
	unsaved?: number;
}

/** What a side can do to a few of its rolls, such as "re-roll one Hit roll or one Wound roll". */
interface Rule {
	type: LimitedChange;
	/** The rolls that it's for. */
	rolls: readonly LimitedRoll[];
	/** How many rolls of an activation it can change. */
	count: number;
}

/** How many attacks get through each roll on average. */
interface Passing {
	/** For each attack. */
	hits: number;
	lethalHits: number;
	/** For each hit that has to wound. */
	wounds: number;
	devastating: number;
	/** For each wound that has to be saved. */
	unsaved: number;
}

/** A result that a rule can change, such as a failed roll. */
interface Candidate {
	/** The chance that a roll has it. */
	chance: number;
	/** The wounds that changing it makes a difference of on average. */
	gain: number;
}

/** What a rule can change among the rolls of a weapon, by the kind of roll, from the results that gain most. */
type Candidates = Record<LimitedRoll, Candidate[]>;

/** Fewer dice than this are still to come when their worth is remembered. */
const KEY_SIZE = 256;

/** More damage rolls than this don't make it any likelier that one of them is worth a change. */
const MAX_DAMAGE_ROLLS = 100;

/**
 * What it's worth to have a rule that changes a few rolls at each point of an activation, in the wounds that it makes a
 * difference of on average, when its side uses it once that gains at least as much as keeping it. The attacks still to
 * come are taken to go the way they do on average, and to be allocated to the models of one group.
 */
export class ChangePlan {
	private readonly passing: (Passing | null)[];
	private readonly candidates: (Candidates | null)[];
	/** The worths at the start of each weapon's attacks, filled in from the last weapon. */
	private readonly starts: number[][] = [];
	/** The worths before each number of a weapon's damage rolls, by the weapon. */
	private readonly damage: number[][][] = [];
	/** The worths by the weapon and what's still to come of its attacks. */
	private readonly known = new Map<number, number[]>();
	private readonly count: number;

	/**
	 * @param wounds The Wounds characteristic of the group's models.
	 * @param canUse Whether its side can use the rule for a weapon.
	 */
	constructor(
		{ type, rolls, count }: Rule,
		private readonly weapons: readonly ResolvedWeapon[],
		group: number,
		wounds: number,
		canUse: (defence: ResolvedDefence) => boolean,
	) {
		this.count = count;
		const usable = weapons.map((weapon) => {
			const defence = weapon.defences[group];
			return defence && canUse(defence) ? { weapon, defence } : null;
		});
		this.passing = usable.map(
			(use) => use && getPassing(use.weapon, use.defence, group),
		);
		this.candidates = usable.map((use) => {
			if (!use) return null;
			const all = GET_CANDIDATES[type](use.weapon, use.defence, wounds);
			const get = (roll: LimitedRoll) =>
				rolls.includes(roll) ? all[roll] : [];
			return {
				attacks: get("attacks"),
				hit: get("hit"),
				wound: get("wound"),
				save: get("save"),
				damage: get("damage"),
			};
		});
	}

	/**
	 * What it's worth to keep one more use of the rule for what's still to come: the rest of a weapon's attacks, and
	 * those of the weapons after it.
	 * @param index The weapon's place in the activation.
	 * @param left How many uses are left, that one included. The more there are, the less another one is worth.
	 */
	public getWorth(
		index: number,
		{ attacks = 0, hits = 0, wounds = 0, unsaved = 0 }: Upcoming,
		left: number,
	): number {
		// The same numbers come up again and again while an activation is played out many times.
		const isSmall = attacks + hits + wounds + unsaved < KEY_SIZE;
		const key =
			(((index * KEY_SIZE + attacks) * KEY_SIZE + hits) * KEY_SIZE + wounds) *
				KEY_SIZE +
			unsaved;
		let worths = isSmall ? this.known.get(key) : undefined;
		if (!worths) {
			worths = this.weigh(index, attacks, hits, wounds, unsaved);
			if (isSmall) this.known.set(key, worths);
		}
		return getLast(worths, left);
	}

	/** The worths, by how many uses of the rule are left. */
	private weigh(
		index: number,
		attacks: number,
		hits: number,
		wounds: number,
		unsaved: number,
	): number[] {
		const passing = this.passing[index];
		const candidates = this.candidates[index];
		if (!passing || !candidates) return this.getStart(index + 1);

		const woundRolls = hits + attacks * passing.hits;
		const saves =
			wounds + attacks * passing.lethalHits + woundRolls * passing.wounds;
		const damageRolls =
			unsaved + woundRolls * passing.devastating + saves * passing.unsaved;

		// From the last roll of the weapon's attacks to the first one, each of which can be the best one to change.
		const afterSaves = this.getDamageWorths(index, damageRolls);
		const afterWounds = addRolls(afterSaves, saves, candidates.save);
		const afterHits = addRolls(afterWounds, woundRolls, candidates.wound);
		return addRolls(afterHits, attacks, candidates.hit);
	}

	/** The worths before a weapon's first roll. */
	private getStart(index: number): number[] {
		const weapon = this.weapons[index];
		if (!weapon) return Array.from({ length: this.count + 1 }, () => 0);
		const known = this.starts[index];
		if (known) return known;

		const { count, attacks, extraAttacks } = weapon;
		const extra = extraAttacks.reduce(
			(sum, dice) => sum + averageDice(dice),
			0,
		);
		const average = count * (averageDice(attacks) + extra);
		const start = addRolls(
			this.weigh(index, average, 0, 0, 0),
			1,
			this.candidates[index]?.attacks ?? [],
		);
		this.starts[index] = start;
		return start;
	}

	/** The worths before this many damage rolls of a weapon, which can be a fraction of one more. */
	private getDamageWorths(index: number, rolls: number): number[] {
		const next = this.getStart(index + 1);
		const candidates = this.candidates[index]?.damage ?? [];
		if (candidates.length === 0) return next;

		const known = this.damage[index] ?? [next];
		this.damage[index] = known;
		const most = Math.min(rolls, MAX_DAMAGE_ROLLS);
		// They're rolled for one attack at a time.
		while (known.length <= Math.ceil(most)) {
			known.push(addRolls(known.at(-1) ?? next, 1, candidates));
		}
		const above = known[Math.ceil(most)] ?? next;
		return (known[Math.floor(most)] ?? next).map(
			(below, left) =>
				below + (most - Math.floor(most)) * ((above[left] ?? 0) - below),
		);
	}
}

/** What the last use of a rule adds to what all of those that are left are worth. */
function getLast(worths: number[], left: number): number {
	return (worths[left] ?? 0) - (worths[left - 1] ?? 0);
}

/**
 * The worths before some rolls that are made together, from those after them. Each use of the rule goes to the best
 * result that's left, if changing that gains more than keeping it.
 * @param rolls How many there are, which can be a fraction of one more.
 * @param candidates The results that the rule can change, from the one that gains most.
 */
function addRolls(
	after: number[],
	rolls: number,
	candidates: Candidate[],
): number[] {
	if (candidates.length === 0) return after;
	return after.map((kept, left) => {
		let worth = kept;
		for (let use = 1; use <= left; use++) {
			const keeping = getLast(after, left - use + 1);
			let share = 0;
			let before = 0;
			for (const { chance, gain } of candidates) {
				share += chance;
				// The chance that there are enough results that gain at least this much.
				const enough = getChanceOf(use, rolls, share);
				worth += (enough - before) * Math.max(0, gain - keeping);
				before = enough;
			}
		}
		return worth;
	});
}

/** The chance that something happens to at least this many of some rolls, of which there can be a fraction of one more. */
function getChanceOf(count: number, rolls: number, chance: number): number {
	const whole = Math.floor(rolls);
	let ways = 1;
	let fewer = 0;
	let oneShort = 0;
	for (let happened = 0; happened < count; happened++) {
		oneShort =
			happened > whole
				? 0
				: ways * chance ** happened * (1 - chance) ** (whole - happened);
		fewer += oneShort;
		ways *= (whole - happened) / (happened + 1);
	}
	return 1 - fewer + oneShort * (rolls - whole) * chance;
}

/** The results of a weapon's rolls that each kind of rule can change. */
const GET_CANDIDATES: Record<
	LimitedChange,
	(
		weapon: ResolvedWeapon,
		defence: ResolvedDefence,
		wounds: number,
	) => Candidates
> = {
	limitedReroll: (weapon, defence, wounds) => {
		const { gains } = defence;
		return {
			attacks: getLowestAttacks(weapon, gains.attacks),
			hit: [
				{
					chance: weapon.hit ? getOpenFailures(weapon.hit) : 0,
					gain: gains.hit,
				},
			],
			wound: [{ chance: getOpenFailures(defence.wound), gain: gains.wound }],
			save: [{ chance: getOpenFailures(defence.save), gain: gains.save }],
			damage: getRerolledDamage(weapon, defence, wounds),
		};
	},
	changeToSix: (weapon, defence, wounds) => {
		const { sixGains } = defence;
		const getRolls = (
			check: Parameters<typeof getChances>[0],
			{ failure, success }: ResolvedDefence["sixGains"]["hit"],
		): Candidate[] => {
			const chances = getChances(check);
			return [
				{ chance: 1 - chances.success, gain: failure },
				{ chance: chances.success - chances.critical, gain: success },
			];
		};
		return {
			attacks: [],
			hit: weapon.hit ? getRolls(weapon.hit, sixGains.hit) : [],
			wound: getRolls(defence.wound, sixGains.wound),
			// Those are the defender's, which has another way to choose them.
			save: [],
			damage: getChangedDamage(weapon, defence, wounds),
		};
	},
};

/**
 * What a re-roll does for the number of attacks, of which it re-rolls the lowest dice.
 * @param worth The wounds that one more attack is worth.
 */
function getLowestAttacks(
	{ count, attacks }: ResolvedWeapon,
	worth: number,
): Candidate[] {
	const { sides, rerollUpTo } = attacks;
	const dice = count * attacks.count;
	if (dice === 0 || rerollUpTo !== undefined) return [];

	const getChance = (atLeast: number) =>
		((sides - atLeast + 1) / sides) ** dice;
	return Array.from({ length: sides }, (_, index) => {
		const lowest = index + 1;
		return {
			chance: getChance(lowest) - getChance(lowest + 1),
			gain: ((sides + 1) / 2 - lowest) * worth,
		};
	});
}

/** What a re-roll does for each damage roll, unless another rule has re-rolled it. */
function getRerolledDamage(
	{ damage, rerollDamageUpTo }: ResolvedWeapon,
	defence: ResolvedDefence,
	wounds: number,
): Candidate[] {
	if (damage.count === 0) return [];

	const totals = [...getTotals(damage)].map(([total, chance]) => ({
		total,
		chance,
		loss: averageLoss(Math.max(1, total), defence, wounds),
	}));
	const average = totals.reduce(
		(sum, { chance, loss }) => sum + chance * loss,
		0,
	);
	return totals
		.filter(({ total }) => total > rerollDamageUpTo)
		.map(({ chance, loss }) => ({ chance, gain: average - loss }));
}

/** What a 6 does for each damage roll, of which it changes the lowest dice. */
function getChangedDamage(
	{ damage, rerollDamageUpTo }: ResolvedWeapon,
	defence: ResolvedDefence,
	wounds: number,
): Candidate[] {
	if (damage.count === 0) return [];

	const rolls = getLowestDice(damage);
	const again = rolls
		.filter(({ total }) => total <= rerollDamageUpTo)
		.reduce((sum, { chance }) => sum + chance, 0);
	const getLoss = (total: number) =>
		averageLoss(Math.max(1, total), defence, wounds);
	return rolls.map(({ total, lowest, chance }) => ({
		chance: chance * ((total > rerollDamageUpTo ? 1 : 0) + again),
		gain: getLoss(total - lowest + readD6(6, damage.sides)) - getLoss(total),
	}));
}

/** Every total of a roll with the lowest of its dice, and the chance of both. */
function getLowestDice({
	count,
	sides,
	bonus,
}: Dice): { total: number; lowest: number; chance: number }[] {
	let rolls = [{ total: bonus, lowest: sides, chance: 1 }];
	for (let i = 0; i < count; i++) {
		const next = new Map<string, (typeof rolls)[number]>();
		for (const { total, lowest, chance } of rolls) {
			for (let face = 1; face <= sides; face++) {
				const roll = { total: total + face, lowest: Math.min(lowest, face) };
				const key = `${roll.total} ${roll.lowest}`;
				const known = next.get(key)?.chance ?? 0;
				next.set(key, { ...roll, chance: known + chance / sides });
			}
		}
		rolls = [...next.values()];
	}
	return rolls;
}

function getPassing(
	weapon: ResolvedWeapon,
	defence: ResolvedDefence,
	group: number,
): Passing {
	const { rolling, lethal } = getAverageHits(weapon);
	const woundChances = getChances(defence.wound);
	const devastating = weapon.devastatingWounds ? woundChances.critical : 0;
	return {
		hits: rolling,
		lethalHits: lethal,
		wounds: woundChances.success - devastating,
		devastating,
		unsaved: 1 - getSaveChance(weapon, group),
	};
}
