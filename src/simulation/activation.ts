import type { LimitedRoll, SubstitutedRoll } from "./effects";
import { RerollPlan, type Upcoming } from "./rerolls";
import type { ResolvedDefence, ResolvedWeapon } from "./resolve";
import {
	type Choice,
	canReplaceSave,
	canRerollSave,
	protects,
	type Remaining,
	type Resources,
	RULES,
	Survival,
} from "./survival";
import type { TargetGroup } from "./types";
import type { DefendingUnit } from "./unit";

/** What a side can only use a few times in an activation, apart from the attacker's re-rolls. */
type Limited = SubstitutedRoll | keyof Resources;

const NOTHING: Record<Limited, number> = {
	hit: 0,
	wound: 0,
	damage: 0,
	save: 0,
	rerollSave: 0,
	zeroDamage: 0,
	zeroUnsavedDamage: 0,
	zeroFirstUnsavedDamage: 0,
};

/** The rolls that the attacker can have a die for. The defender can only have one for its saves. */
const ATTACKER_ROLLS = ["hit", "wound", "damage"] as const;

/** A difference this small comes from rounding. */
const TIE = 1e-9;

/** The defender's re-rolls are only for saves. */
const SAVE: LimitedRoll[] = ["save"];

/**
 * What the defender can change the Damage of an attack to 0 with. Once its save has failed, the rules that need that are
 * used first, because the others can be kept for Devastating Wounds.
 */
const ZERO_DAMAGE = {
	unsaved: ["zeroUnsavedDamage", "zeroDamage"],
	mortal: ["zeroDamage"],
} as const;

/**
 * Keeps track of what each side can only use a few times in an activation, such as a Miracle dice, the Stealth
 * Drones of a Ghostkeel or a Command Re-roll. Each is used on the weapon that it's worth most against, out of the ones
 * that haven't attacked yet, unless its rule says which attacks it's for. Re-rolls are used once that gains as much as
 * keeping them for later. Once the defender is down to the last model that one of its rules protects, it uses the rule
 * whenever that gives the model a better chance to survive the activation. If other units attack it afterwards, what
 * the defender has is for their weapons too.
 */
export class Activation {
	/** Those of the unit that attacks, and then those of the units after it. */
	private readonly weapons: readonly ResolvedWeapon[];
	/** The place of each weapon among them, which its version for critical wounds shares. */
	private readonly places = new Map<ResolvedWeapon, number>();
	private readonly limits: Record<Limited, number>;
	/** How many rolls the attacker's limited re-rolls can re-roll in an activation, by the rolls that they're for. */
	private readonly rerollLimits = new Map<string, number>();
	/** What each weapon is the best one left for, by its place and the group that its attacks are allocated to. */
	private readonly plans: Set<string>[][] = [];
	/** What each limited re-roll is worth, by its rolls and then by the group, worked out once it's needed. */
	private readonly rerollPlans = new Map<string, RerollPlan[]>();
	/** The chance that the last model of a group survives, by the group, worked out once it's needed. */
	private readonly survival = new Map<number, Survival>();
	private left: Record<Limited, number> = { ...NOTHING };
	private rerollsLeft = new Map<string, number>();
	/** All of the attacker's re-rolls that are left, so that once they're used up nothing has to be looked up. */
	private rerollCount = 0;
	/** The ids of the weapons that have hit, of those that a rule waits for. */
	private readonly hit = new Set<string>();
	private readonly awaited: ReadonlySet<string>;

	/**
	 * @param own The weapons of the unit that attacks.
	 * @param groups The models that the weapons attack.
	 * @param later The weapons of the units that attack the same models after it.
	 */
	constructor(
		private readonly own: readonly ResolvedWeapon[],
		private readonly groups: readonly Pick<TargetGroup, "wounds">[],
		later: readonly ResolvedWeapon[] = [],
	) {
		this.weapons = [...own, ...later];
		this.awaited = new Set(
			own.flatMap(({ mortalWounds }) => mortalWounds?.hitBy ?? []),
		);
		const limits = { ...NOTHING };
		for (const defence of this.weapons.flatMap(({ defences }) => defences)) {
			for (const rule of RULES) {
				const count = rule === "save" ? 1 : defence[rule];
				if (protects(defence, rule)) {
					limits[rule] = Math.max(limits[rule], count);
				}
			}
		}
		for (const defence of own.flatMap(({ defences }) => defences)) {
			for (const roll of ATTACKER_ROLLS) {
				if (defence.substitutes[roll]) limits[roll] = 1;
			}
			// Every weapon has the re-rolls of the unit's rules, which the whole activation shares.
			for (const { key, count } of defence.rerolls) {
				this.rerollLimits.set(
					key,
					Math.max(this.rerollLimits.get(key) ?? 0, count),
				);
			}
		}
		this.limits = limits;
		this.reset();

		// The weapons are planned from the last one, so that the best of the later ones is known.
		const best = new Map<string, number>();
		for (const [place, weapon] of [...this.weapons.entries()].reverse()) {
			const isOwn = place < own.length;
			this.places.set(weapon, place);
			if (weapon.critical) this.places.set(weapon.critical, place);
			this.plans[place] = weapon.defences.map((defence, group) => {
				const uses = new Set<string>();
				for (const [limited, gain] of getGains(defence)) {
					// The dice of the units that attack later are their own.
					if (!isOwn && isAttackerRoll(limited)) continue;
					const key = `${limited} ${group}`;
					const later = best.get(key) ?? 0;
					if (gain > 0 && gain >= later) uses.add(limited);
					best.set(key, Math.max(later, gain));
				}
				return uses;
			});
		}
	}

	/**
	 * Starts another activation, with everything available again.
	 * @param before That of the unit that attacked just before, if the defender only has what it left of its rules.
	 */
	public reset(before?: Activation): void {
		this.left = { ...this.limits };
		if (before) {
			for (const rule of RULES) {
				this.left[rule] = Math.min(this.left[rule], before.left[rule]);
			}
		}
		this.hit.clear();
		if (this.rerollLimits.size === 0) return;
		this.rerollsLeft = new Map(this.rerollLimits);
		this.rerollCount = 0;
		for (const count of this.rerollLimits.values()) this.rerollCount += count;
	}

	/** Whether a weapon attacks: rules for the target of some attacks only work once one of those has hit. */
	public canAttack({ mortalWounds }: ResolvedWeapon): boolean {
		return mortalWounds?.hitBy?.some((id) => this.hit.has(id)) ?? true;
	}

	/** Remembers that an attack of the weapon has hit. */
	public noteHit({ id }: ResolvedWeapon): void {
		if (this.awaited.has(id)) this.hit.add(id);
	}

	/** Whether the attacker has any of its limited re-rolls left. */
	public get hasRerolls(): boolean {
		return this.rerollCount > 0;
	}

	/**
	 * Whether the attacker re-rolls a roll of the weapon with one of its limited re-rolls. It uses those for one kind
	 * of roll first, and keeps those for several kinds, such as "one Hit roll or one Wound roll", for later.
	 * @param group The group that the weapon's attacks are allocated to.
	 * @param gain The wounds that it makes a difference of on average.
	 * @param upcoming What's still to come of the weapon's attacks.
	 */
	public reroll(
		weapon: ResolvedWeapon,
		roll: LimitedRoll,
		group: number,
		gain: number,
		upcoming: Upcoming,
	): boolean {
		const rerolls = weapon.defences[group]?.rerolls;
		if (this.rerollCount === 0 || !rerolls || gain <= TIE) return false;

		for (const { key, rolls } of rerolls) {
			const left = this.rerollsLeft.get(key) ?? 0;
			if (
				left > 0 &&
				rolls.includes(roll) &&
				this.isWorthIt(weapon, key, rolls, group, gain, upcoming)
			) {
				this.rerollsLeft.set(key, left - 1);
				this.rerollCount--;
				return true;
			}
		}
		return false;
	}

	/**
	 * Returns the value of the die that replaces one of the attacker's rolls for the weapon, or 0 if it doesn't use
	 * one on it.
	 * @param group The group that the weapon's attacks are allocated to.
	 */
	public substitute(
		weapon: ResolvedWeapon,
		roll: Exclude<SubstitutedRoll, "save">,
		group: number,
	): number {
		if (this.left[roll] === 0 || !this.isPlanned(weapon, roll, group)) {
			return 0;
		}
		this.left[roll]--;
		return weapon.defences[group]?.substitutes[roll]?.value ?? 0;
	}

	/** Whether the defender may still use a die that makes a save against this weapon succeed. */
	public mayReplaceSave({ defences }: ResolvedWeapon): boolean {
		return this.left.save > 0 && defences.some(canReplaceSave);
	}

	/**
	 * Returns the value of the die that the defender uses for this save, or 0. It decides before the save is rolled.
	 * @param group The group of the model that the attack is allocated to.
	 */
	public replaceSave(
		weapon: ResolvedWeapon,
		group: number,
		unit: DefendingUnit,
		remaining: Remaining,
	): number {
		const defence = weapon.defences[group];
		if (
			this.left.save === 0 ||
			!defence ||
			!canReplaceSave(defence) ||
			!this.choose(weapon, "save", group, unit, remaining)
		) {
			return 0;
		}
		this.left.save--;
		return defence.substitutes.save?.value ?? 0;
	}

	/** Whether the defender may still re-roll a failed save against this weapon. */
	public mayRerollSave({ defences }: ResolvedWeapon): boolean {
		return this.left.rerollSave > 0 && defences.some(canRerollSave);
	}

	/**
	 * Whether the defender re-rolls a save that failed.
	 * @param group The group of the model that the attack is allocated to.
	 */
	public rerollSave(
		weapon: ResolvedWeapon,
		group: number,
		unit: DefendingUnit,
		remaining: Remaining,
	): boolean {
		const defence = weapon.defences[group];
		if (
			this.left.rerollSave === 0 ||
			!defence ||
			!canRerollSave(defence) ||
			!this.choose(weapon, "rerollSave", group, unit, remaining)
		) {
			return false;
		}
		this.left.rerollSave--;
		return true;
	}

	/** Whether anything is left that changes the damage of an attack after its saving throw. */
	public mayChangeDamage(): boolean {
		return (
			this.left.damage > 0 ||
			this.left.zeroDamage > 0 ||
			this.left.zeroUnsavedDamage > 0 ||
			this.left.zeroFirstUnsavedDamage > 0
		);
	}

	/**
	 * Whether the defender changes the Damage of an attack to 0. It decides before the damage is rolled.
	 * @param group The group of the model that the attack is allocated to.
	 * @param isMortal Whether it's a Devastating Wound, rather than an attack whose saving throw failed.
	 */
	public zeroDamage(
		weapon: ResolvedWeapon,
		group: number,
		unit: DefendingUnit,
		remaining: Remaining,
		isMortal = false,
	): boolean {
		const defence = weapon.defences[group];
		if (!defence) return false;

		// Some rules always change the first failed saves.
		if (
			!isMortal &&
			this.left.zeroFirstUnsavedDamage > 0 &&
			defence.zeroFirstUnsavedDamage > 0
		) {
			this.left.zeroFirstUnsavedDamage--;
			return true;
		}
		for (const rule of ZERO_DAMAGE[isMortal ? "mortal" : "unsaved"]) {
			if (
				this.left[rule] > 0 &&
				defence[rule] > 0 &&
				this.choose(weapon, rule, group, unit, remaining, isMortal)
			) {
				this.left[rule]--;
				return true;
			}
		}
		return false;
	}

	/**
	 * Whether the defender uses a rule now. For the last model that the rule protects, it does whenever that gives
	 * the model a better chance to survive. Otherwise, or if that makes no difference, the rule is used on the weapon
	 * that it's kept for.
	 * @param isMortal Whether it's for a Devastating Wound.
	 */
	private choose(
		weapon: ResolvedWeapon,
		choice: Choice,
		group: number,
		unit: DefendingUnit,
		remaining: Remaining,
		isMortal = false,
	): boolean {
		if (countProtected(weapon, choice, unit) === 1) {
			const gain = this.getSurvival(group).getGain(
				this.getPlace(weapon),
				choice,
				unit.getWoundsLeft(group),
				this.left,
				remaining,
				isMortal,
			);
			if (Math.abs(gain) > TIE) return gain > 0;
		}
		return choice === "rerollSave"
			? this.isWorthIt(
					weapon,
					"save",
					SAVE,
					group,
					weapon.defences[group]?.gains.save ?? 0,
					{ wounds: remaining.saves },
				)
			: this.isPlanned(weapon, choice, group);
	}

	/** Whether using a limited re-roll gains at least as much on average as keeping it for what's still to come. */
	private isWorthIt(
		weapon: ResolvedWeapon,
		key: string,
		rolls: LimitedRoll[],
		group: number,
		gain: number,
		upcoming: Upcoming,
	): boolean {
		let plans = this.rerollPlans.get(key);
		if (!plans) {
			const isSave = key === "save";
			plans = this.groups.map(
				({ wounds }, index) =>
					new RerollPlan(
						isSave ? this.weapons : this.own,
						index,
						wounds,
						rolls,
						(defence) =>
							isSave
								? canRerollSave(defence)
								: defence.rerolls.some((other) => other.key === key),
					),
			);
			this.rerollPlans.set(key, plans);
		}
		const plan = plans[group];
		if (!plan) return false;
		return gain >= plan.getWorth(this.getPlace(weapon), upcoming) - TIE;
	}

	private getPlace(weapon: ResolvedWeapon): number {
		return this.places.get(weapon) ?? -1;
	}

	private getSurvival(group: number): Survival {
		let survival = this.survival.get(group);
		if (!survival) {
			survival = new Survival(
				this.weapons,
				group,
				this.groups[group]?.wounds ?? 0,
				this.limits,
			);
			this.survival.set(group, survival);
		}
		return survival;
	}

	private isPlanned(
		weapon: ResolvedWeapon,
		limited: string,
		group: number,
	): boolean {
		return this.plans[this.getPlace(weapon)]?.[group]?.has(limited) ?? false;
	}
}

function isAttackerRoll(limited: string): boolean {
	return ATTACKER_ROLLS.some((roll) => roll === limited);
}

/** How many models are left that the rule protects. */
function countProtected(
	{ defences }: ResolvedWeapon,
	choice: Choice,
	unit: DefendingUnit,
): number {
	let models = 0;
	for (const [index, defence] of defences.entries()) {
		if (protects(defence, choice)) models += unit.getModelsLeft(index);
	}
	return models;
}

/** What each use gains against a group, in the wounds that a model loses on average. */
function getGains(defence: ResolvedDefence): [string, number][] {
	return [
		...Object.entries(defence.substitutes).map(
			([roll, { gain }]): [string, number] => [roll, gain],
		),
		...ZERO_DAMAGE.unsaved.map((rule): [string, number] => [
			rule,
			defence[rule] > 0 ? defence.unsavedDamage : 0,
		]),
	];
}
