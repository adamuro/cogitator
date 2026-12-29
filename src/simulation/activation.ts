import { ChangePlan, type Upcoming } from "./changes";
import type { LimitedChange, LimitedRoll, SubstitutedRoll } from "./effects";
import type { ResolvedDefence, ResolvedWeapon } from "./resolve";
import {
	AFTER_SAVE,
	type Choice,
	canReplaceSave,
	canRerollSave,
	canUseAfterSave,
	protects,
	type Remaining,
	type Resources,
	RULES,
	Survival,
} from "./survival";
import type { TargetGroup } from "./types";
import type { DefendingUnit } from "./unit";

/** What a side can only use a few times in an activation, apart from the attacker's changes to its rolls. */
type Limited = SubstitutedRoll | keyof Resources;

/** The models that attacks are allocated to. */
type Group = Pick<TargetGroup, "wounds">;

const NOTHING: Record<Limited, number> = {
	hit: 0,
	wound: 0,
	damage: 0,
	save: 0,
	rerollSave: 0,
	sixSave: 0,
	zeroDamage: 0,
	zeroUnsavedDamage: 0,
	zeroFirstUnsavedDamage: 0,
};

/** The rolls that the attacker can have a die for. The defender can only have one for its saves. */
const ATTACKER_ROLLS = ["hit", "wound", "damage"] as const;

/** A difference this small comes from rounding. */
const TIE = 1e-9;

/**
 * What the defender can change the Damage of an attack to 0 with. Once its save has failed, the rules that need that are
 * used first, because the others can be kept for Devastating Wounds.
 */
const ZERO_DAMAGE = {
	unsaved: ["zeroUnsavedDamage", "zeroDamage"],
	mortal: ["zeroDamage"],
} as const;

/** Keeps track of how many of its rolls the attacker can still change in one way, by the rolls that its rules are for. */
class ChangesLeft {
	/** How many rolls of an activation each rule can change. */
	private readonly limits = new Map<string, number>();
	private left = new Map<string, number>();
	/** What's left of all of them, so that once they're used up nothing has to be looked up. */
	private count = 0;
	/** What each rule is worth, by its rolls and then by the group, worked out once it's needed. */
	private readonly plans = new Map<string, ChangePlan[]>();

	constructor(
		private readonly type: LimitedChange,
		private readonly weapons: readonly ResolvedWeapon[],
		private readonly groups: readonly Group[],
	) {
		// Every weapon has the rules of the unit, which the whole activation shares.
		for (const { changes } of weapons.flatMap(({ defences }) => defences)) {
			for (const { key, count } of changes[type]) {
				this.limits.set(key, Math.max(this.limits.get(key) ?? 0, count));
			}
		}
	}

	public reset(): void {
		if (this.limits.size === 0) return;
		this.left = new Map(this.limits);
		this.count = 0;
		for (const count of this.limits.values()) this.count += count;
	}

	public get hasAny(): boolean {
		return this.count > 0;
	}

	/**
	 * Whether the attacker changes a roll of a weapon. It uses the rules for one kind of roll first, and keeps those for
	 * several kinds, such as "one Hit roll or one Wound roll", for later.
	 * @param place The weapon's place in the activation.
	 */
	public use(
		weapon: ResolvedWeapon,
		place: number,
		roll: LimitedRoll,
		group: number,
		gain: number,
		upcoming: Upcoming,
	): boolean {
		const rules = weapon.defences[group]?.changes[this.type];
		if (this.count === 0 || !rules || gain <= TIE) return false;

		for (const { key, rolls } of rules) {
			const left = this.left.get(key) ?? 0;
			if (left === 0 || !rolls.includes(roll)) continue;
			const plan = this.getPlans(key, rolls)[group];
			if (plan && gain >= plan.getWorth(place, upcoming, left) - TIE) {
				this.left.set(key, left - 1);
				this.count--;
				return true;
			}
		}
		return false;
	}

	private getPlans(key: string, rolls: LimitedRoll[]): ChangePlan[] {
		let plans = this.plans.get(key);
		if (!plans) {
			const rule = {
				type: this.type,
				rolls,
				count: this.limits.get(key) ?? 0,
			};
			plans = this.groups.map(
				({ wounds }, group) =>
					new ChangePlan(rule, this.weapons, group, wounds, ({ changes }) =>
						changes[this.type].some((other) => other.key === key),
					),
			);
			this.plans.set(key, plans);
		}
		return plans;
	}
}

/**
 * Keeps track of what each side can only use a few times in an activation, such as a Miracle dice, the Stealth
 * Drones of a Ghostkeel or a Command Re-roll. Each is used on the weapon that it's worth most against, out of the ones
 * that haven't attacked yet, unless its rule says which attacks it's for. Re-rolls, and rolls that the attacker changes
 * to a 6, are used once that gains as much as keeping them for later. Once the defender is down to the last model that
 * one of its rules protects, it uses the rule whenever that gives the model a better chance to survive the activation.
 * If other units attack it afterwards, what the defender has is for their weapons too.
 */
export class Activation {
	/** Those of the unit that attacks, and then those of the units after it. */
	private readonly weapons: readonly ResolvedWeapon[];
	/** The place of each weapon among them, which its version for critical wounds shares. */
	private readonly places = new Map<ResolvedWeapon, number>();
	private readonly limits: Record<Limited, number>;
	/** The rolls that the attacker can re-roll, such as with a Command Re-roll, and those that it can change to a 6. */
	private readonly changes: Record<LimitedChange, ChangesLeft>;
	/** What each weapon is the best one left for, by its place and the group that its attacks are allocated to. */
	private readonly plans: Set<string>[][] = [];
	/** What the defender's re-rolls of saves are worth, by the group, worked out once it's needed. */
	private readonly savePlans = new Map<number, ChangePlan>();
	/** The chance that the last model of a group survives, by the group, worked out once it's needed. */
	private readonly survival = new Map<number, Survival>();
	private left: Record<Limited, number> = { ...NOTHING };
	/** The ids of the weapons that have hit, of those that a rule waits for. */
	private readonly hit = new Set<string>();
	private readonly awaited: ReadonlySet<string>;

	/**
	 * @param own The weapons of the unit that attacks.
	 * @param groups The models that the weapons attack.
	 * @param later The weapons of the units that attack the same models after it.
	 */
	constructor(
		own: readonly ResolvedWeapon[],
		private readonly groups: readonly Group[],
		later: readonly ResolvedWeapon[] = [],
	) {
		this.weapons = [...own, ...later];
		this.changes = {
			limitedReroll: new ChangesLeft("limitedReroll", own, groups),
			changeToSix: new ChangesLeft("changeToSix", own, groups),
		};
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
		this.changes.limitedReroll.reset();
		this.changes.changeToSix.reset();
	}

	/** Whether a weapon attacks: rules for the target of some attacks only work once one of those has hit. */
	public canAttack({ mortalWounds }: ResolvedWeapon): boolean {
		return mortalWounds?.hitBy?.some((id) => this.hit.has(id)) ?? true;
	}

	/** Remembers that an attack of the weapon has hit. */
	public noteHit({ id }: ResolvedWeapon): void {
		if (this.awaited.has(id)) this.hit.add(id);
	}

	/** Whether the attacker can still change any of its rolls in this way. */
	public canChange(type: LimitedChange): boolean {
		return this.changes[type].hasAny;
	}

	/** Whether it can in any way. */
	public get canChangeAny(): boolean {
		const { limitedReroll, changeToSix } = this.changes;
		return limitedReroll.hasAny || changeToSix.hasAny;
	}

	/**
	 * Whether the attacker changes a roll of the weapon in this way.
	 * @param group The group that the weapon's attacks are allocated to.
	 * @param gain The wounds that it makes a difference of on average.
	 * @param upcoming What's still to come of the weapon's attacks.
	 */
	public change(
		type: LimitedChange,
		weapon: ResolvedWeapon,
		roll: LimitedRoll,
		group: number,
		gain: number,
		upcoming: Upcoming,
	): boolean {
		const place = this.getPlace(weapon);
		return this.changes[type].use(weapon, place, roll, group, gain, upcoming);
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

	/** Whether anything is left that changes what an attack does after its saving throw. */
	public mayChangeAttack(): boolean {
		return (
			this.left.damage > 0 ||
			this.left.sixSave > 0 ||
			this.left.zeroDamage > 0 ||
			this.left.zeroUnsavedDamage > 0 ||
			this.left.zeroFirstUnsavedDamage > 0
		);
	}

	/**
	 * Whether the defender changes a save that failed to a 6, so that the attack doesn't get past it.
	 * @param group The group of the model that the attack is allocated to.
	 */
	public changeSave(
		weapon: ResolvedWeapon,
		group: number,
		unit: DefendingUnit,
		remaining: Remaining,
	): boolean {
		const defence = weapon.defences[group];
		if (
			this.left.sixSave === 0 ||
			!defence ||
			!canUseAfterSave(defence, "sixSave") ||
			// The attack does nothing anyway.
			this.isFirstUnsaved(defence) ||
			!this.choose(weapon, "sixSave", group, unit, remaining)
		) {
			return false;
		}
		this.left.sixSave--;
		return true;
	}

	/** Whether a rule that always changes the Damage of the first failed saves to 0 still does. */
	private isFirstUnsaved({ zeroFirstUnsavedDamage }: ResolvedDefence): boolean {
		return this.left.zeroFirstUnsavedDamage > 0 && zeroFirstUnsavedDamage > 0;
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

		if (!isMortal && this.isFirstUnsaved(defence)) {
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
		if (choice !== "rerollSave") return this.isPlanned(weapon, choice, group);

		// Like the attacker's, a re-roll is used once that gains at least as much as keeping it for what's still to come.
		const worth = this.getSavePlan(group).getWorth(
			this.getPlace(weapon),
			{ wounds: remaining.saves },
			this.left.rerollSave,
		);
		return (weapon.defences[group]?.gains.save ?? 0) >= worth - TIE;
	}

	private getSavePlan(group: number): ChangePlan {
		let plan = this.savePlans.get(group);
		if (!plan) {
			plan = new ChangePlan(
				{
					type: "limitedReroll",
					rolls: ["save"],
					count: this.limits.rerollSave,
				},
				this.weapons,
				group,
				this.groups[group]?.wounds ?? 0,
				canRerollSave,
			);
			this.savePlans.set(group, plan);
		}
		return plan;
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
		...AFTER_SAVE.map((rule): [string, number] => [
			rule,
			canUseAfterSave(defence, rule) ? defence.unsavedDamage : 0,
		]),
	];
}
