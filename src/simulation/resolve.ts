import {
	averageDice,
	type Dice,
	fixed,
	getTotals,
	parseDice,
	readD6,
} from "./dice";
import {
	type Effect,
	type EffectType,
	type LimitedChange,
	type LimitedRoll,
	type Reroll,
	SUBSTITUTES,
	type SubstitutedRoll,
} from "./effects";
import { countModels } from "./groups";
import {
	fitsWeapon,
	type Keyword,
	type KeywordName,
	matchesKeywords,
	parseKeyword,
} from "./keywords";
import type {
	AttackingWeapon,
	Fight,
	MortalWounds,
	Situation,
	Target,
	TargetGroup,
} from "./types";

/** A roll of one D6. Every number refers to the unmodified result. */
export interface Check {
	/** The lowest result that succeeds. 7 means it always fails. */
	minimum: number;
	/** The lowest result that is a critical. 7 means there are none. */
	critical: number;
	/** Results up to this one are re-rolled. 0 means there are no re-rolls. */
	rerollUpTo: number;
	/** Set if nothing can re-roll it, not even a limited re-roll, as with indirect and snap shooting. */
	isFinal?: true;
}

/** What one weapon needs to roll against one group of defending models. */
export interface ResolvedDefence {
	wound: Check;
	save: Check;
	/** Subtracted from the damage of each attack. */
	damageReduction: number;
	halfDamage: boolean;
	/** The roll needed to ignore a lost wound. 7 means it can't be ignored. */
	feelNoPain: number;
	mortalFeelNoPain: number;
	/** The dice that can replace one roll of the activation, like a Miracle dice, by the roll. */
	substitutes: Partial<Record<SubstitutedRoll, Substitute>>;
	/** How the attacker can change a few of its rolls, such as "re-roll one Hit roll". */
	changes: Record<LimitedChange, LimitedRule[]>;
	/** How many failed saves of the activation the defender can re-roll. */
	rerollSave: number;
	/** How many failed saves of the activation the defender can change to a 6. */
	sixSave: number;
	/**
	 * The wounds that re-rolling one failed roll makes a difference of on average, for the side that rolls it, or 0 if
	 * it can't be re-rolled or the failed rolls are all re-rolled anyway. For attacks, what each one more is worth.
	 */
	gains: Record<Exclude<LimitedRoll, "damage">, number>;
	/** The wounds that changing one of the attacker's rolls to a 6 makes a difference of on average. */
	sixGains: Record<"hit" | "wound", SixGain>;
	/** How many attacks of the activation the defender can change to Damage 0, Devastating Wounds included. */
	zeroDamage: number;
	/** How many more it can change once their saves fail. */
	zeroUnsavedDamage: number;
	/** How many of the first attacks of the activation whose saves fail get Damage 0. */
	zeroFirstUnsavedDamage: number;
	/** The wounds that a model loses on average to one attack whose save failed. */
	unsavedDamage: number;
}

/** A die that replaces one roll, like a Miracle dice. */
export interface Substitute {
	/** The unmodified result that the roll counts as. */
	value: number;
	/** The wounds that it makes a difference of on average, which decides which weapon it's used for. */
	gain: number;
}

/** A rule for a few rolls of an activation, such as "re-roll one Hit roll or one Wound roll". */
export interface LimitedRule {
	/** The rolls that it's for, as in "hit/wound". */
	key: string;
	rolls: LimitedRoll[];
	/** How many of them it can change. */
	count: number;
}

/** What a 6 gains in place of another result. */
export interface SixGain {
	/** In place of one that failed. */
	failure: number;
	/** In place of one that succeeded, but wasn't a critical. */
	success: number;
}

export interface ResolvedWeapon {
	id: string;
	count: number;
	attacks: Dice;
	/** Attacks each weapon gains from Rapid Fire, Blast and Cleave. */
	extraAttacks: Dice[];
	/** Null when the weapon hits automatically. */
	hit: Check | null;
	/** Set for a rule that inflicts mortal wounds, whose dice are its attacks and whose mortal wounds are its hits. */
	mortalWounds?: ResolvedMortalWounds;
	sustainedHits: Dice | null;
	lethalHits: boolean;
	devastatingWounds: boolean;
	precision: boolean;
	damage: Dice;
	/** Damage up to this number is re-rolled. 0 means there are no re-rolls. */
	rerollDamageUpTo: number;
	/** In the same order as the target's groups. */
	defences: ResolvedDefence[];
	/** The weapon as it is for attacks that are critical wounds, if a rule improves only those. */
	critical?: ResolvedWeapon;
}

export interface ResolvedMortalWounds {
	/** What each dice inflicts from a result on, from the lowest to the highest. */
	results: { roll: number; wounds: Dice }[];
	/** The most that they inflict together. */
	max: number;
	/** The ids of the weapons of which one has to hit first, if the rule needs that. */
	hitBy?: string[];
}

/** Everything that affects one weapon's attacks in one fight. */
interface Context {
	weapon: AttackingWeapon;
	situation: Situation;
	target: Target;
	keywords: Keyword[];
	/** From the attacker. */
	attackEffects: Effect[];
	/** From the target. */
	targetEffects: Effect[];
}

const NEVER = 7;

/** Rolls that never succeed, or always, without any re-rolls. */
const FAILURE: Check = { minimum: NEVER, critical: NEVER, rerollUpTo: 0 };
const CRITICAL: Check = { minimum: 1, critical: 1, rerollUpTo: 0 };

/**
 * Works out every weapon of an attack against a target that has this many models left. Which of them are gone makes no
 * difference, because only Blast and Cleave depend on them, and rules with as many dice as there are models.
 */
export function resolveAttack(
	{ attack, target }: Fight,
	models = countModels(target.groups),
): ResolvedWeapon[] {
	const groups = target.groups.map((group, index) => ({
		...group,
		models: index === 0 ? models : 0,
	}));
	return attack.weapons.map((weapon) =>
		resolveWeapon(weapon, attack.situation, { ...target, groups }),
	);
}

/** Works out everything that can be known about a weapon's attacks before rolling dice. */
export function resolveWeapon(
	weapon: AttackingWeapon,
	situation: Situation,
	target: Target,
): ResolvedWeapon {
	const context = getContext(weapon, situation, target);
	if (weapon.mortalWounds) {
		return resolveMortalWounds(context, weapon.mortalWounds);
	}
	const { keywords, attackEffects, targetEffects } = context;
	const { profile } = weapon;
	const [newSkill] = getValues(attackEffects, "newSkill").sort((a, b) => a - b);
	const newAttacks = getBest(attackEffects, "newAttacks");
	const newDamage = getBest(attackEffects, "newDamage");

	const meltaDamage = situation.halfRange
		? getKeywordValue(keywords, "MELTA").bonus
		: 0;
	const attacks = addBonus(
		newAttacks ? fixed(newAttacks) : parseDice(profile.attacks),
		sumValues([...attackEffects, ...targetEffects], "attacks"),
	);
	const rerollUpTo = getTotalReroll(
		attacks,
		getReroll(attackEffects, "rerollAttacks"),
	);
	const damage = addBonus(
		newDamage ? fixed(newDamage) : parseDice(profile.damage),
		sumValues(attackEffects, "damage") + meltaDamage,
	);
	const offence: Offence = {
		hit:
			profile.skill === undefined || hasKeyword(keywords, "TORRENT")
				? null
				: resolveHit(context, newSkill ?? profile.skill),
		sustainedHits: hasKeyword(keywords, "SUSTAINED HITS")
			? getKeywordValue(keywords, "SUSTAINED HITS")
			: null,
		lethalHits: hasKeyword(keywords, "LETHAL HITS"),
		devastatingWounds: hasKeyword(keywords, "DEVASTATING WOUNDS"),
		damage,
		rerollDamageUpTo: getTotalReroll(
			damage,
			getReroll(attackEffects, "rerollDamage"),
		),
	};
	const critical = resolveCritical(weapon, situation, target);
	const defences = target.groups.map((group, index) =>
		resolveDefence(context, group, offence, critical?.defences[index]?.save),
	);

	return {
		id: weapon.id,
		count: weapon.count,
		attacks: { ...attacks, ...(rerollUpTo > 0 && { rerollUpTo }) },
		extraAttacks: getExtraAttacks(context),
		...offence,
		lethalHits:
			offence.lethalHits &&
			!(offence.devastatingWounds && isWoundRollBetter(defences[0])),
		// Torrent weapons can't have Precision, even if a rule gives it to them.
		precision:
			hasKeyword(keywords, "PRECISION") && !hasKeyword(keywords, "TORRENT"),
		defences,
		...(critical && { critical }),
	};
}

/** Works out the weapon with the effects that are only for critical wounds, if it has any. */
function resolveCritical(
	weapon: AttackingWeapon,
	situation: Situation,
	target: Target,
): ResolvedWeapon | undefined {
	if (!weapon.effects.some(({ when }) => when?.criticalWound)) return undefined;

	const effects = weapon.effects.map((effect) => ({
		...effect,
		when: { ...effect.when, criticalWound: undefined },
	}));
	return resolveWeapon({ ...weapon, effects }, situation, target);
}

/**
 * Works out dice that inflict mortal wounds. Each mortal wound is like a hit that always is a critical wound with
 * Devastating Wounds, so only Feel No Pain can save the target from it. What changes attacks doesn't change it.
 */
function resolveMortalWounds(
	{ weapon, situation, target, keywords }: Context,
	{ results, max, isPerTarget, hitBy }: MortalWounds,
): ResolvedWeapon {
	const context = getContext(weapon, situation, {
		...target,
		effects: target.effects.filter(isFeelNoPain),
	});
	const offence: Offence = {
		hit: null,
		sustainedHits: null,
		lethalHits: false,
		devastatingWounds: true,
		damage: fixed(1),
		rerollDamageUpTo: 0,
	};
	return {
		id: weapon.id,
		count: weapon.count * (isPerTarget ? countModels(target.groups) : 1),
		attacks: parseDice(weapon.profile.attacks),
		extraAttacks: [],
		...offence,
		mortalWounds: {
			results: results.map(({ roll, wounds }) => ({
				roll,
				wounds: parseDice(wounds),
			})),
			max: max ?? Number.POSITIVE_INFINITY,
			...(hitBy && { hitBy }),
		},
		precision: hasKeyword(keywords, "PRECISION"),
		defences: target.groups.map((group) => ({
			...resolveDefence(
				context,
				{ ...group, effects: group.effects.filter(isFeelNoPain) },
				offence,
			),
			wound: CRITICAL,
			save: FAILURE,
		})),
	};
}

function isFeelNoPain({ type }: Effect): boolean {
	return type === "feelNoPain" || type === "mortalFeelNoPain";
}

/** What's known about a weapon's attacks before it's known which models they're allocated to. */
type Offence = Pick<
	ResolvedWeapon,
	| "hit"
	| "sustainedHits"
	| "lethalHits"
	| "devastatingWounds"
	| "damage"
	| "rerollDamageUpTo"
>;

function getContext(
	weapon: AttackingWeapon,
	situation: Situation,
	target: Target,
): Context {
	function applies({ when = {} }: Effect): boolean {
		return (
			!when.criticalWound &&
			fitsWeapon(weapon, when) &&
			(!when.target || matchesKeywords(when.target, target.keywords)) &&
			(!when.situation || situation[when.situation]) &&
			(when.damage === undefined ||
				Number(weapon.profile.damage) === when.damage)
		);
	}

	const attackEffects = weapon.effects.filter(applies);
	const targetEffects = target.effects.filter(applies);
	const gainedKeywords = attackEffects.flatMap((effect) =>
		effect.type === "keyword" ? effect.value : [],
	);
	const lostKeywords = [...attackEffects, ...targetEffects].flatMap(
		(effect): string[] => (effect.type === "lostKeyword" ? [effect.value] : []),
	);

	return {
		weapon,
		situation,
		target,
		keywords: [...weapon.profile.keywords, ...gainedKeywords]
			.flatMap((text) => parseKeyword(text) ?? [])
			.filter(
				(keyword) =>
					!lostKeywords.includes(keyword.name) &&
					(!keyword.target || matchesKeywords(keyword.target, target.keywords)),
			),
		attackEffects,
		targetEffects,
	};
}

function getExtraAttacks({ keywords, situation, target }: Context): Dice[] {
	const models = countModels(target.groups);
	const perFiveModels = ["BLAST", "CLEAVE"] as const;

	return [
		...perFiveModels.map((name) =>
			fixed(getKeywordValue(keywords, name).bonus * Math.floor(models / 5)),
		),
		situation.halfRange ? getKeywordValue(keywords, "RAPID FIRE") : fixed(0),
	].filter((dice) => averageDice(dice) > 0);
}

/**
 * Whether the target has the benefit of cover against a ranged attack. A rule only gives it to a unit whose models all
 * have that rule. Weapons that ignore cover take it away, unless the unit has Stealth.
 */
function isInCover(context: Context, indirect: boolean): boolean {
	const { situation, target, keywords, attackEffects } = context;
	if (hasEffect(attackEffects, "noCover")) return false;

	const groups = target.groups.map((group) => getOwnEffects(context, group));
	const doAllHave = (...types: EffectType[]) =>
		groups.every((own) => types.some((type) => hasEffect(own, type)));
	if (doAllHave("stealth")) return true;
	return (
		(situation.cover || indirect || doAllHave("cover", "stealth")) &&
		!hasKeyword(keywords, "IGNORES COVER")
	);
}

/** Whether Heavy weapons get their bonus, which needs a unit that barely moved and isn't engaged. */
function isSteady({ steady, stationary, attackerEngaged }: Situation): boolean {
	return (steady || stationary) && !attackerEngaged;
}

/**
 * Whether shooting into or out of a combat makes the hit rolls worse. Close-Quarters weapons don't mind as long as they
 * shoot at what the unit is engaged with.
 */
function isHindered({ situation, keywords, attackEffects }: Context): boolean {
	const { attackerEngaged, engagedElsewhere, targetEngaged } = situation;
	const isUsedToIt =
		hasEffect(attackEffects, "noEngagedPenalty") ||
		(!engagedElsewhere && hasKeyword(keywords, "CLOSE-QUARTERS"));
	return targetEngaged || (attackerEngaged && !isUsedToIt);
}

function resolveHit(context: Context, skill: number): Check {
	const { weapon, situation, keywords } = context;
	const { attackEffects, targetEffects } = context;
	const effects = [...attackEffects, ...targetEffects];
	const ranged = weapon.type === "ranged";

	if (ranged && situation.snapShooting) {
		const minimum = Math.min(6, ...getValues(attackEffects, "snapHits"));
		return { minimum, critical: NEVER, rerollUpTo: 0, isFinal: true };
	}

	const indirect = situation.indirect && hasKeyword(keywords, "INDIRECT FIRE");

	/* Modifiers to the characteristic have no limit, modifiers to the roll do. */
	const skillModifiers = getValues(effects, "skill");
	if (ranged && isInCover(context, indirect)) skillModifiers.push(-1);
	if (ranged && situation.plungingFire) skillModifiers.push(1);

	const rollModifiers = getValues(effects, "hitRoll");
	if (hasKeyword(keywords, "HEAVY") && isSteady(situation)) {
		rollModifiers.push(1);
	}
	if (ranged && isHindered(context)) rollModifiers.push(-1);

	const psychic = hasKeyword(keywords, "PSYCHIC");
	const modifiedSkill = clamp(
		skill -
			sumModifiers(
				skillModifiers,
				psychic || hasEffect(effects, "ignoreSkillModifiers"),
			),
		2,
		6,
	);
	const check = getCheck({
		required: modifiedSkill,
		modifier: sumModifiers(
			rollModifiers,
			psychic || hasEffect(effects, "ignoreHitModifiers"),
		),
		critical: Math.min(
			hasKeyword(keywords, "CONVERSION") && !situation.halfRange ? 4 : 6,
			...getValues(effects, "criticalHits"),
		),
		reroll: getReroll(effects, "rerollHits"),
		lowest: getBest(targetEffects, "lowestHit"),
		onlyCritical: hasEffect(effects, "onlyCriticalHits"),
	});
	if (!indirect) return check;

	const lowestHit = situation.stationary && situation.spotted ? 4 : 6;
	return {
		minimum: Math.max(check.minimum, lowestHit),
		critical: Math.max(check.critical, lowestHit),
		rerollUpTo: 0,
		isFinal: true,
	};
}

function resolveWound(context: Context, toughness: number): Check {
	const { weapon, situation, keywords, attackEffects, targetEffects } = context;
	const strength = Math.max(
		1,
		weapon.profile.strength +
			sumModifiers(
				getValues([...attackEffects, ...targetEffects], "strength"),
				hasEffect(attackEffects, "ignoreStrengthModifiers"),
			),
	);
	const effects = [...attackEffects, ...targetEffects].filter(
		({ when }) => !when?.stronger || strength > toughness,
	);
	const charged = situation.charged && hasKeyword(keywords, "LANCE");

	return getCheck({
		required: getWoundRoll(strength, toughness),
		modifier:
			sumModifiers(
				getValues(effects, "woundRoll"),
				hasEffect(effects, "ignoreWoundModifiers"),
			) + (charged ? 1 : 0),
		critical: Math.min(
			6,
			...keywords.flatMap(({ roll }) => roll ?? []),
			...getValues(effects, "criticalWounds"),
		),
		reroll: getBestReroll([
			getReroll(effects, "rerollWounds"),
			hasKeyword(keywords, "TWIN-LINKED") ? "failed" : null,
		]),
		onlyCritical: hasEffect(effects, "onlyCriticalWounds"),
	});
}

/** Everything that changes the weapon's attacks against a group: what the whole unit has, and these models. */
function getOwnEffects(
	{ weapon, situation, target }: Context,
	group: TargetGroup,
): Effect[] {
	return getContext(weapon, situation, {
		...target,
		effects: [...target.effects, ...group.effects],
	}).targetEffects;
}

/** @param criticalSave The save against critical wounds, if that's another one. */
function resolveDefence(
	context: Context,
	group: TargetGroup,
	offence: Offence,
	criticalSave?: Check,
): ResolvedDefence {
	const { weapon, attackEffects } = context;
	const own = getOwnEffects(context, group);

	const toughness = Math.max(
		1,
		group.toughness +
			sumValues(own, "toughness") +
			sumValues(attackEffects, "targetToughness"),
	);
	const save = getSave(group.save, own, sumValues(attackEffects, "targetSave"));
	const [newAp = weapon.profile.ap] = getValues(attackEffects, "newAp");
	const ap = Math.max(
		0,
		newAp +
			sumModifiers(
				getValues([...attackEffects, ...own], "ap"),
				hasEffect(attackEffects, "ignoreApModifiers"),
			),
	);
	const ignoresDamage = hasEffect(attackEffects, "ignoreDamageModifiers");
	// An attack never does less than 1 damage, which is also all that it can be changed to.
	const damageReduction = hasEffect(own, "newDamage")
		? Number.POSITIVE_INFINITY
		: -sumValues(own, "damage");
	const feelNoPain = Math.min(NEVER, ...getValues(own, "feelNoPain"));
	const invulnerable = Math.min(NEVER, ...getValues(own, "invulnerable"));
	const isInvulnerable = invulnerable <= Math.min(6, save + ap);

	const defence: Rolls = {
		wound: resolveWound(context, toughness),
		save: getCheck({
			required: Math.min(save + ap, invulnerable),
			modifier: 0,
			critical: NEVER,
			reroll: getBestReroll([
				getReroll(own, "rerollSaves"),
				isInvulnerable ? getReroll(own, "rerollInvulnerableSaves") : null,
			]),
		}),
		damageReduction: ignoresDamage
			? Math.min(0, damageReduction)
			: damageReduction,
		halfDamage: hasEffect(own, "halfDamage") && !ignoresDamage,
		feelNoPain,
		mortalFeelNoPain: Math.min(
			feelNoPain,
			...getValues(own, "mortalFeelNoPain"),
		),
	};
	return {
		...defence,
		...weighAttack(
			offence,
			defence,
			group.wounds,
			{
				hit: getBest(attackEffects, "substituteHit"),
				wound: getBest(attackEffects, "substituteWound"),
				damage: getBest(attackEffects, "substituteDamage"),
				save: getBest(own, "substituteSave"),
			},
			criticalSave,
		),
		changes: {
			limitedReroll: getLimitedRules(attackEffects, "limitedReroll"),
			changeToSix: getLimitedRules(attackEffects, "changeToSix"),
		},
		rerollSave: countSaves(own, "limitedReroll"),
		sixSave: countSaves(own, "changeToSix"),
		zeroDamage: sumValues(own, "zeroDamage"),
		zeroUnsavedDamage: sumValues(own, "zeroUnsavedDamage"),
		zeroFirstUnsavedDamage: sumValues(own, "zeroFirstUnsavedDamage"),
	};
}

/**
 * The Save of a model with everything that changes it, as the number that it has to roll.
 * @param change What the attacker adds to it.
 */
export function getSave(base: number, own: Effect[], change = 0): number {
	const effects = own
		.filter((effect) => effect.type === "save")
		// How far one that has a limit can improve it depends on all of the others.
		.sort((a, b) => (a.best ? 1 : 0) - (b.best ? 1 : 0));
	let save = Math.min(base, ...getValues(own, "newSave")) - change;
	for (const { value, best } of effects) {
		const changed = save - value;
		save = best ? Math.min(save, Math.max(best, changed)) : changed;
	}
	return Math.max(2, save);
}

/** What one weapon rolls against one group of defending models. */
type Rolls = Omit<
	ResolvedDefence,
	| "substitutes"
	| "changes"
	| "rerollSave"
	| "sixSave"
	| "gains"
	| "sixGains"
	| "zeroDamage"
	| "zeroUnsavedDamage"
	| "zeroFirstUnsavedDamage"
	| "unsavedDamage"
>;

/**
 * Works out what an allocated attack is worth, and what each side gains from the dice that replace rolls and from the
 * rolls that it can change, in the wounds that a model loses on average. That decides where it uses them.
 * @param values The value of the die that replaces each roll, or 0 if there's none.
 * @param criticalSave The save against critical wounds.
 */
function weighAttack(
	offence: Offence,
	defence: Rolls,
	wounds: number,
	values: Record<SubstitutedRoll, number>,
	criticalSave = defence.save,
): Pick<
	ResolvedDefence,
	"substitutes" | "gains" | "sixGains" | "unsavedDamage"
> {
	const inflict = (damage: number) => averageLoss(damage, defence, wounds);
	const unsaved = averageDamage(offence, inflict);
	const getDanger = (save: Check) => (1 - getChances(save).success) * unsaved;
	const danger = getDanger(defence.save);
	const devastating = averageDamage(offence, (damage) =>
		averageLoss(damage, defence, wounds, true),
	);
	const criticalWound = offence.devastatingWounds
		? devastating
		: getDanger(criticalSave);
	const hit = getAverage(defence.wound, danger, criticalWound);
	const criticalHit =
		(offence.lethalHits ? danger : hit) +
		(offence.sustainedHits ? averageDice(offence.sustainedHits) * hit : 0);

	const { hit: hitCheck, damage } = offence;
	const weigh: Record<SubstitutedRoll, ((value: number) => number) | null> = {
		hit: hitCheck && ((value) => getGain(hitCheck, value, hit, criticalHit)),
		wound: (value) => getGain(defence.wound, value, danger, criticalWound),
		// The die replaces one of the dice of the damage roll, which isn't re-rolled then.
		damage:
			damage.count > 0
				? (value) =>
						averageDamage(
							{
								damage: {
									...damage,
									count: damage.count - 1,
									bonus: damage.bonus + readD6(value, damage.sides),
								},
								rerollDamageUpTo: 0,
							},
							inflict,
						) - unsaved
				: null,
		save: (value) => getGain(defence.save, value, unsaved, unsaved),
	};

	const substitutes: ResolvedDefence["substitutes"] = {};
	for (const roll of Object.values(SUBSTITUTES)) {
		const value = values[roll];
		const gain = weigh[roll];
		if (value > 0 && gain) substitutes[roll] = { value, gain: gain(value) };
	}

	// A failed roll that's re-rolled is worth as much as a roll of its own.
	const gains: ResolvedDefence["gains"] = {
		attacks: hitCheck ? getAverage(hitCheck, hit, criticalHit) : hit,
		hit: hitCheck ? getRerollGain(hitCheck, hit, criticalHit) : 0,
		wound: getRerollGain(defence.wound, danger, criticalWound),
		save: getRerollGain(defence.save, unsaved, unsaved),
	};
	const sixGains: ResolvedDefence["sixGains"] = {
		hit: getSixGain(hitCheck, hit, criticalHit),
		wound: getSixGain(defence.wound, danger, criticalWound),
	};
	return { substitutes, gains, sixGains, unsavedDamage: unsaved };
}

const LIMITED_ROLLS: LimitedRoll[] = [
	"attacks",
	"hit",
	"wound",
	"damage",
	"save",
];

/**
 * The rules among these effects that change a few rolls in this way, of which those for the same rolls add up. Those for
 * the fewest rolls come first, because the others are more useful later.
 */
function getLimitedRules(
	effects: Effect[],
	type: LimitedChange,
): LimitedRule[] {
	const rules = new Map<string, LimitedRule>();
	for (const effect of effects) {
		if (effect.type !== type || effect.value <= 0) continue;

		const rolls = LIMITED_ROLLS.filter((roll) => effect.rolls.includes(roll));
		const key = rolls.join("/");
		const count = (rules.get(key)?.count ?? 0) + effect.value;
		rules.set(key, { key, rolls, count });
	}
	return [...rules.values()].sort((a, b) => a.rolls.length - b.rolls.length);
}

/** How many saves the rules of the models can change in this way. */
function countSaves(own: Effect[], type: LimitedChange): number {
	const rule = getLimitedRules(own, type).find(({ key }) => key === "save");
	return rule?.count ?? 0;
}

/** What re-rolling a failed roll gains, or 0 if that isn't allowed or the failed rolls are all re-rolled anyway. */
function getRerollGain(check: Check, success: number, critical: number) {
	if (check.isFinal || check.rerollUpTo >= check.minimum - 1) return 0;
	return getAverage({ ...check, rerollUpTo: 0 }, success, critical);
}

/** What changing a roll to a 6 gains, which isn't always a critical, as with snap shooting. */
function getSixGain(
	check: Check | null,
	success: number,
	critical: number,
): SixGain {
	if (!check) return { failure: 0, success: 0 };
	const six = check.critical <= 6 ? critical : success;
	return { failure: six, success: six - success };
}

/**
 * The wounds that a model loses on average to an attack with this damage, which is reduced for Devastating Wounds too.
 * @param wounds The most that it can lose.
 * @param isMortal Whether they're mortal wounds, which the model can have a better chance to ignore.
 */
export function averageLoss(
	damage: number,
	defence: Pick<
		Rolls,
		"halfDamage" | "damageReduction" | "feelNoPain" | "mortalFeelNoPain"
	>,
	wounds: number,
	isMortal = false,
): number {
	const suffered = getSuffered(
		isMortal ? defence.mortalFeelNoPain : defence.feelNoPain,
	);
	return Math.min(wounds, reduceDamage(damage, defence) * suffered);
}

/** The chance that a lost wound isn't ignored with Feel No Pain. */
export function getSuffered(feelNoPain: number): number {
	return feelNoPain > 6 ? 1 : (feelNoPain - 1) / 6;
}

/** The chance of each damage roll, after any re-roll. An attack never does less than 1 damage. */
export function getDamageChances({
	damage,
	rerollDamageUpTo,
}: Pick<Offence, "damage" | "rerollDamageUpTo">): Map<number, number> {
	const totals = getTotals(damage);
	const kept = new Map<number, number>();
	for (const [total, chance] of totals)
		addChance(kept, Math.max(1, total), chance);

	const chances = new Map<number, number>();
	for (const [total, chance] of totals) {
		if (total > rerollDamageUpTo) {
			addChance(chances, Math.max(1, total), chance);
			continue;
		}
		for (const [again, chanceAgain] of kept) {
			addChance(chances, again, chance * chanceAgain);
		}
	}
	return chances;
}

function addChance(
	chances: Map<number, number>,
	value: number,
	chance: number,
) {
	chances.set(value, (chances.get(value) ?? 0) + chance);
}

/** The average of something that depends on the damage roll, after any re-roll. */
function averageDamage(
	offence: Pick<Offence, "damage" | "rerollDamageUpTo">,
	getValue: (damage: number) => number,
): number {
	let average = 0;
	for (const [damage, chance] of getDamageChances(offence)) {
		average += chance * getValue(damage);
	}
	return average;
}

/** The average worth of a roll, from what a success and a critical are worth. */
function getAverage(check: Check, success: number, critical: number): number {
	const chances = getChances(check);
	return (
		(chances.success - chances.critical) * success + chances.critical * critical
	);
}

/** What replacing a roll with a die of this value gains on average. */
function getGain(
	check: Check,
	value: number,
	success: number,
	critical: number,
): number {
	const replaced =
		value >= check.critical ? critical : value >= check.minimum ? success : 0;
	return replaced - getAverage(check, success, critical);
}

/** Damage after it's halved and reduced, which never takes it below 1. */
export function reduceDamage(
	damage: number,
	{
		halfDamage,
		damageReduction,
	}: Pick<Rolls, "halfDamage" | "damageReduction">,
): number {
	const halved = halfDamage ? damage / 2 : damage;
	return Math.max(1, Math.ceil(halved - damageReduction));
}

export function getWoundRoll(strength: number, toughness: number): number {
	if (strength >= toughness * 2) return 2;
	if (strength > toughness) return 3;
	if (strength === toughness) return 4;
	if (strength * 2 > toughness) return 5;
	return 6;
}

/** Turns a roll and its modifiers into the unmodified results that succeed. */
function getCheck(roll: {
	required: number;
	modifier: number;
	critical: number;
	reroll: Reroll | null;
	/** The lowest unmodified result that can succeed. */
	lowest?: number;
	/** Whether everything that succeeds is a critical. */
	onlyCritical?: boolean;
}): Check {
	const modifier = clamp(roll.modifier, -1, 1);
	// An unmodified 1 always fails and a critical always succeeds.
	const minimum = clamp(
		roll.required - modifier,
		Math.max(2, roll.lowest ?? 0),
		roll.critical,
	);
	const critical = roll.onlyCritical ? minimum : roll.critical;
	const rerollUpTo = {
		none: 0,
		ones: 1,
		onesAndTwos: Math.min(2, minimum - 1),
		failed: minimum - 1,
		nonCritical: critical - 1,
	}[roll.reroll ?? "none"];

	return { minimum, critical, rerollUpTo };
}

/** Re-rolls any total below the average, or only the lowest possible one. */
function getTotalReroll(dice: Dice, reroll: Reroll | null): number {
	if (!reroll || dice.count === 0) return 0;
	if (reroll === "ones") return dice.count + dice.bonus;
	return Math.ceil(averageDice(dice)) - 1;
}

/** The chance that a check succeeds and the chance that it's a critical, after re-rolls. */
export function getChances({ minimum, critical, rerollUpTo }: Check) {
	function getChance(lowest: number): number {
		const kept = Math.max(lowest, rerollUpTo + 1);
		return (NEVER - kept + (rerollUpTo * (NEVER - lowest)) / 6) / 6;
	}
	return { success: getChance(minimum), critical: getChance(critical) };
}

/**
 * How many hits each of a weapon's attacks has on average: those that roll to wound, and those that wound automatically
 * with Lethal Hits.
 */
export function getAverageHits({
	hit,
	sustainedHits,
	lethalHits,
}: ResolvedWeapon): { rolling: number; lethal: number } {
	const { success, critical } = hit
		? getChances(hit)
		: { success: 1, critical: 0 };
	const lethal = lethalHits ? critical : 0;
	const extra = sustainedHits ? averageDice(sustainedHits) * critical : 0;
	return { rolling: success - lethal + extra, lethal };
}

/** The chance that a group saves a wound of the weapon, on average if critical wounds have another save. */
export function getSaveChance(
	{ defences, devastatingWounds, critical }: ResolvedWeapon,
	group: number,
): number {
	const defence = defences[group];
	if (!defence) return 1;

	const save = getChances(defence.save).success;
	const criticalSave = critical?.defences[group]?.save;
	// Nothing saves a model from Devastating Wounds.
	if (!criticalSave || devastatingWounds) return save;
	const wound = getChances(defence.wound);
	const share = wound.critical / wound.success;
	return save + share * (getChances(criticalSave).success - save);
}

/** The chance that a check fails and can still be re-rolled, because no other rule has re-rolled it. */
export function getOpenFailures({
	minimum,
	rerollUpTo,
	isFinal,
}: Check): number {
	if (isFinal) return 0;
	return Math.max(0, Math.min(minimum, NEVER) - 1 - rerollUpTo) / 6;
}

/**
 * Lethal Hits are optional, because a hit that wounds automatically can't cause Devastating Wounds.
 * Checks whether rolling to wound gets past the target's saves more often.
 */
function isWoundRollBetter(defence?: ResolvedDefence): boolean {
	if (!defence) return false;

	const wound = getChances(defence.wound);
	const unsaved = 1 - getChances(defence.save).success;
	return wound.critical + (wound.success - wound.critical) * unsaved > unsaved;
}

function hasKeyword(keywords: Keyword[], name: KeywordName): boolean {
	return keywords.some((keyword) => keyword.name === name);
}

/** Several instances of an ability don't add up, so this returns the best one. */
function getKeywordValue(keywords: Keyword[], name: KeywordName): Dice {
	return keywords
		.filter((keyword) => keyword.name === name)
		.map((keyword) => keyword.value)
		.reduce(
			(best, value) => (averageDice(value) > averageDice(best) ? value : best),
			fixed(0),
		);
}

function getValues(effects: Effect[], type: EffectType): number[] {
	return effects.flatMap((effect) =>
		effect.type === type &&
		"value" in effect &&
		typeof effect.value === "number"
			? effect.value
			: [],
	);
}

/** The highest value of an effect, or 0 if there's none. */
function getBest(effects: Effect[], type: EffectType): number {
	return Math.max(0, ...getValues(effects, type));
}

function sumValues(effects: Effect[], type: EffectType): number {
	return sumModifiers(getValues(effects, type));
}

function sumModifiers(modifiers: number[], ignoreNegative = false): number {
	return modifiers
		.filter((modifier) => modifier > 0 || !ignoreNegative)
		.reduce((sum, modifier) => sum + modifier, 0);
}

function hasEffect(effects: Effect[], type: EffectType): boolean {
	return effects.some((effect) => effect.type === type);
}

function getReroll(
	effects: Effect[],
	type:
		| "rerollAttacks"
		| "rerollHits"
		| "rerollWounds"
		| "rerollDamage"
		| "rerollSaves"
		| "rerollInvulnerableSaves",
): Reroll | null {
	return getBestReroll(
		effects.map((effect) => (effect.type === type ? effect.value : null)),
	);
}

function getBestReroll(rerolls: (Reroll | null)[]): Reroll | null {
	const order: Reroll[] = ["nonCritical", "failed", "onesAndTwos", "ones"];
	return order.find((reroll) => rerolls.includes(reroll)) ?? null;
}

function addBonus(dice: Dice, bonus: number): Dice {
	return { ...dice, bonus: dice.bonus + bonus };
}

function clamp(value: number, minimum: number, maximum: number): number {
	return Math.min(Math.max(value, minimum), maximum);
}
