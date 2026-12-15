import { averageDice, getTotals } from "./dice";
import type { LimitedRoll } from "./effects";
import {
	averageLoss,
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

/** How many attacks get through each roll on average, and how often one fails that could still be re-rolled. */
interface Passing {
	/** For each attack. */
	hits: number;
	lethalHits: number;
	missed: number;
	/** For each hit that has to wound. */
	wounds: number;
	devastating: number;
	notWounded: number;
	/** For each wound that has to be saved. */
	unsaved: number;
	notSaved: number;
}

/** The damage rolls of a weapon, and what a re-roll is worth before each number of them. */
interface DamageRolls {
	/** Each total that can be re-rolled, with its chance and the wounds that it costs the target on average. */
	totals: { chance: number; loss: number }[];
	/** The chance of a total that another rule re-rolls, which can't be re-rolled again. */
	closed: number;
	average: number;
	/** By the number of rolls still to come. */
	worths: number[];
}

/** Fewer dice than this are still to come when their worth is remembered. */
const KEY_SIZE = 256;

/** More damage rolls than this don't make it any likelier that one of them is worth a re-roll. */
const MAX_DAMAGE_ROLLS = 100;

/**
 * What a limited re-roll is worth at each point of an activation, in the wounds that it makes a difference of on
 * average, when its side uses it once that gains at least as much as keeping it. The attacks still to come are taken to
 * go the way they do on average, and to be allocated to the models of one group.
 */
export class RerollPlan {
	private readonly passing: (Passing | null)[];
	/** The worth at the start of each weapon's attacks, filled in from the last weapon. */
	private readonly starts: number[] = [];
	/** The damage rolls of each weapon that has any worth re-rolling. */
	private readonly damage: (DamageRolls | null)[];
	/** What it's worth to keep it, by the weapon and what's still to come of its attacks. */
	private readonly known = new Map<number, number>();

	/**
	 * @param wounds The Wounds characteristic of the group's models.
	 * @param rolls The rolls that the re-roll can be used for.
	 * @param canUse Whether its side can use it for a weapon.
	 */
	constructor(
		private readonly weapons: readonly ResolvedWeapon[],
		private readonly group: number,
		wounds: number,
		private readonly rolls: readonly LimitedRoll[],
		canUse: (defence: ResolvedDefence) => boolean,
	) {
		const usable = weapons.map((weapon) => {
			const defence = weapon.defences[group];
			return defence && canUse(defence) ? { weapon, defence } : null;
		});
		this.passing = usable.map(
			(use) => use && getPassing(use.weapon, use.defence, group),
		);
		this.damage = usable.map((use) =>
			use && rolls.includes("damage") && use.weapon.damage.count > 0
				? getDamageRolls(use.weapon, use.defence, wounds)
				: null,
		);
	}

	/**
	 * What it's worth to keep the re-roll for what's still to come: the rest of a weapon's attacks, and those of the
	 * weapons after it.
	 * @param index The weapon's place in the activation.
	 */
	public getWorth(
		index: number,
		{ attacks = 0, hits = 0, wounds = 0, unsaved = 0 }: Upcoming,
	): number {
		// The same numbers come up again and again while an activation is played out many times.
		const isSmall = attacks + hits + wounds + unsaved < KEY_SIZE;
		if (!isSmall) return this.weigh(index, attacks, hits, wounds, unsaved);

		const key =
			(((index * KEY_SIZE + attacks) * KEY_SIZE + hits) * KEY_SIZE + wounds) *
				KEY_SIZE +
			unsaved;
		let worth = this.known.get(key);
		if (worth === undefined) {
			worth = this.weigh(index, attacks, hits, wounds, unsaved);
			this.known.set(key, worth);
		}
		return worth;
	}

	private weigh(
		index: number,
		attacks: number,
		hits: number,
		wounds: number,
		unsaved: number,
	): number {
		const passing = this.passing[index];
		const gains = this.weapons[index]?.defences[this.group]?.gains;
		if (!passing || !gains) return this.getStart(index + 1);

		const woundRolls = hits + attacks * passing.hits;
		const saves =
			wounds + attacks * passing.lethalHits + woundRolls * passing.wounds;
		const damageRolls =
			unsaved + woundRolls * passing.devastating + saves * passing.unsaved;

		// From the last roll of the weapon's attacks to the first one, each of which can be the best one to re-roll.
		let worth = this.getDamageWorth(index, damageRolls);
		const add = (
			roll: Exclude<LimitedRoll, "damage">,
			rolls: number,
			chance: number,
		) => {
			if (!this.rolls.includes(roll)) return;
			worth += getChanceOfAny(rolls, chance) * Math.max(0, gains[roll] - worth);
		};
		add("save", saves, passing.notSaved);
		add("wound", woundRolls, passing.notWounded);
		add("hit", attacks, passing.missed);
		return worth;
	}

	/** The worth before a weapon's first roll. */
	private getStart(index: number): number {
		const weapon = this.weapons[index];
		if (!weapon) return 0;
		const known = this.starts[index];
		if (known !== undefined) return known;

		const { count, attacks, extraAttacks, defences } = weapon;
		const extra = extraAttacks.reduce(
			(sum, dice) => sum + averageDice(dice),
			0,
		);
		const average = count * (averageDice(attacks) + extra);
		let worth = this.weigh(index, average, 0, 0, 0);
		const dice = count * attacks.count;
		if (
			this.passing[index] &&
			this.rolls.includes("attacks") &&
			dice > 0 &&
			attacks.rerollUpTo === undefined
		) {
			// The lowest of the dice for the number of attacks is the one to re-roll.
			const { sides } = attacks;
			const gain = defences[this.group]?.gains.attacks ?? 0;
			const getChance = (atLeast: number) =>
				((sides - atLeast + 1) / sides) ** dice;
			const kept = worth;
			for (let lowest = 1; lowest <= sides; lowest++) {
				const gained = ((sides + 1) / 2 - lowest) * gain;
				worth +=
					(getChance(lowest) - getChance(lowest + 1)) *
					Math.max(0, gained - kept);
			}
		}
		this.starts[index] = worth;
		return worth;
	}

	/** The worth before this many damage rolls of a weapon, which can be a fraction of one more. */
	private getDamageWorth(index: number, rolls: number): number {
		const damage = this.damage[index];
		if (!damage) return this.getStart(index + 1);

		const { totals, closed, average, worths } = damage;
		if (worths.length === 0) worths.push(this.getStart(index + 1));
		const most = Math.min(rolls, MAX_DAMAGE_ROLLS);
		while (worths.length <= Math.ceil(most)) {
			const next = worths.at(-1) ?? 0;
			worths.push(
				totals.reduce(
					(sum, { chance, loss }) =>
						sum + chance * Math.max(next, average - loss),
					closed * next,
				),
			);
		}
		const below = worths[Math.floor(most)] ?? 0;
		const above = worths[Math.ceil(most)] ?? 0;
		return below + (most - Math.floor(most)) * (above - below);
	}
}

function getDamageRolls(
	{ damage, rerollDamageUpTo }: ResolvedWeapon,
	defence: ResolvedDefence,
	wounds: number,
): DamageRolls {
	const all = [...getTotals(damage)].map(([total, chance]) => ({
		total,
		chance,
		loss: averageLoss(Math.max(1, total), defence, wounds),
	}));
	const totals = all.filter(({ total }) => total > rerollDamageUpTo);
	return {
		totals,
		closed: 1 - totals.reduce((sum, { chance }) => sum + chance, 0),
		average: all.reduce((sum, { chance, loss }) => sum + chance * loss, 0),
		worths: [],
	};
}

function getPassing(
	weapon: ResolvedWeapon,
	defence: ResolvedDefence,
	group: number,
): Passing {
	const { hit, sustainedHits, lethalHits, devastatingWounds } = weapon;
	const hitChances = hit ? getChances(hit) : { success: 1, critical: 0 };
	const woundChances = getChances(defence.wound);
	const devastating = devastatingWounds ? woundChances.critical : 0;
	const lethal = lethalHits ? hitChances.critical : 0;
	return {
		hits:
			hitChances.success -
			lethal +
			(sustainedHits ? averageDice(sustainedHits) * hitChances.critical : 0),
		lethalHits: lethal,
		missed: hit ? getOpenFailures(hit) : 0,
		wounds: woundChances.success - devastating,
		devastating,
		notWounded: getOpenFailures(defence.wound),
		unsaved: 1 - getSaveChance(weapon, group),
		notSaved: getOpenFailures(defence.save),
	};
}

/** The chance that something happens to any of some rolls, of which there can be a fraction of one more. */
function getChanceOfAny(rolls: number, chance: number): number {
	const whole = Math.floor(rolls);
	return 1 - (1 - chance) ** whole * (1 - (rolls - whole) * chance);
}
