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
	type LimitedRoll,
	type Reroll,
	SUBSTITUTES,
	type SubstitutedRoll,
} from "./effects";
import { countModels } from "./groups";
import {
	hasAbility,
	isOfKind,
	type Keyword,
	type KeywordName,
	matchesKeywords,
	parseKeyword,
} from "./keywords";
import type {
	AttackingWeapon,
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
	/** The attacker's limited re-rolls, such as "re-roll one Hit roll". */
	rerolls: LimitedReroll[];
	/** How many failed saves of the activation the defender can re-roll. */
	rerollSave: number;
	/**
	 * The wounds that re-rolling one failed roll makes a difference of on average, for the side that rolls it, or 0 if
	 * the failed rolls are all re-rolled anyway. For attacks, what each one more is worth.
	 */
	gains: Record<Exclude<LimitedRoll, "damage">, number>;
	/** How many attacks of the activation the defender can change to Damage 0 once their saves fail. */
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

/** Re-rolls that the attacker can use a few times in an activation, such as "re-roll one Hit roll or one Wound roll". */
export interface LimitedReroll {
	/** The rolls that it's for, as in "hit/wound". */
	key: string;
	rolls: LimitedRoll[];
	/** How many rolls of the activation it can re-roll. */
	count: number;
}

export interface ResolvedWeapon {
	id: string;
	count: number;
	attacks: Dice;
	/** Attacks each weapon gains from Rapid Fire, Blast and Cleave. */
	extraAttacks: Dice[];
	/** Null when the weapon hits automatically. */
	hit: Check | null;
	/** The most hits that count, which only rules that inflict mortal wounds limit. */
	maxHits?: number;
	sustainedHits: Dice | null;
	lethalHits: boolean;
	devastatingWounds: boolean;
	precision: boolean;
	damage: Dice;
	/** Damage up to this number is re-rolled. 0 means there are no re-rolls. */
	rerollDamageUpTo: number;
	/** In the same order as the target's groups. */
	defences: ResolvedDefence[];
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

	const meltaDamage = situation.halfRange
		? getKeywordValue(keywords, "MELTA").bonus
		: 0;
	const damage = addBonus(
		parseDice(profile.damage),
		sumValues(attackEffects, "damage") + meltaDamage,
	);
	const offence: Offence = {
		hit:
			profile.skill === undefined || hasKeyword(keywords, "TORRENT")
				? null
				: resolveHit(context, profile.skill),
		sustainedHits: hasKeyword(keywords, "SUSTAINED HITS")
			? getKeywordValue(keywords, "SUSTAINED HITS")
			: null,
		lethalHits: hasKeyword(keywords, "LETHAL HITS"),
		devastatingWounds: hasKeyword(keywords, "DEVASTATING WOUNDS"),
		damage,
		rerollDamageUpTo: getDamageReroll(
			damage,
			getReroll(attackEffects, "rerollDamage"),
		),
	};
	const defences = target.groups.map((group) =>
		resolveDefence(context, group, offence),
	);

	return {
		id: weapon.id,
		count: weapon.count,
		attacks: addBonus(
			parseDice(profile.attacks),
			sumValues([...attackEffects, ...targetEffects], "attacks"),
		),
		extraAttacks: getExtraAttacks(context),
		...offence,
		lethalHits:
			offence.lethalHits &&
			!(offence.devastatingWounds && isWoundRollBetter(defences[0])),
		precision: hasKeyword(keywords, "PRECISION"),
		defences,
	};
}

/**
 * Works out dice that inflict mortal wounds. Each dice that's high enough is like a hit that always is a critical wound
 * with Devastating Wounds, so only Feel No Pain can save the target from it. What changes attacks doesn't change it.
 */
function resolveMortalWounds(
	{ weapon, situation, target }: Context,
	{ roll, max }: MortalWounds,
): ResolvedWeapon {
	const context = getContext(weapon, situation, {
		...target,
		effects: target.effects.filter(isFeelNoPain),
	});
	const offence: Offence = {
		hit: { minimum: roll, critical: NEVER, rerollUpTo: 0 },
		sustainedHits: null,
		lethalHits: false,
		devastatingWounds: true,
		damage: fixed(1),
		rerollDamageUpTo: 0,
	};
	return {
		id: weapon.id,
		count: weapon.count,
		attacks: parseDice(weapon.profile.attacks),
		extraAttacks: [],
		...offence,
		maxHits: max,
		precision: false,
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
	const psychic = hasAbility(weapon, "PSYCHIC");

	function applies({ when = {} }: Effect): boolean {
		return (
			(!when.attack || when.attack === weapon.type) &&
			(!when.target || matchesKeywords(when.target, target.keywords)) &&
			(!when.situation || situation[when.situation]) &&
			(when.psychic === undefined || when.psychic === psychic) &&
			(!when.weapon || isOfKind(weapon, when.weapon))
		);
	}

	const attackEffects = weapon.effects.filter(applies);
	const gainedKeywords = attackEffects.flatMap((effect) =>
		effect.type === "keyword" ? effect.value : [],
	);

	return {
		weapon,
		situation,
		target,
		keywords: [...weapon.profile.keywords, ...gainedKeywords]
			.flatMap((text) => parseKeyword(text) ?? [])
			.filter(
				(keyword) =>
					!keyword.target || matchesKeywords(keyword.target, target.keywords),
			),
		attackEffects,
		targetEffects: target.effects.filter(applies),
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

function resolveHit(context: Context, skill: number): Check {
	const { weapon, situation, target, keywords } = context;
	const { attackEffects, targetEffects } = context;
	const effects = [...attackEffects, ...targetEffects];
	const ranged = weapon.type === "ranged";

	if (ranged && situation.snapShooting) {
		return { minimum: 6, critical: NEVER, rerollUpTo: 0 };
	}

	const indirect = situation.indirect && hasKeyword(keywords, "INDIRECT FIRE");
	const inCover =
		(situation.cover ||
			indirect ||
			hasEffect(targetEffects, "cover") ||
			target.groups.every((group) => hasEffect(group.effects, "cover"))) &&
		!hasKeyword(keywords, "IGNORES COVER");

	/* Modifiers to the characteristic have no limit, modifiers to the roll do. */
	const skillModifiers = getValues(effects, "skill");
	if (ranged && inCover) skillModifiers.push(-1);
	if (ranged && situation.plungingFire) skillModifiers.push(1);

	const rollModifiers = getValues(effects, "hitRoll");
	if (situation.stationary && hasKeyword(keywords, "HEAVY")) {
		rollModifiers.push(1);
	}
	if (ranged && situation.engaged && !hasKeyword(keywords, "CLOSE-QUARTERS")) {
		rollModifiers.push(-1);
	}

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
	});
	if (!indirect) return check;

	const lowestHit = situation.stationary && situation.spotted ? 4 : 6;
	return {
		minimum: Math.max(check.minimum, lowestHit),
		critical: Math.max(check.critical, lowestHit),
		rerollUpTo: 0,
	};
}

function resolveWound(context: Context, toughness: number): Check {
	const { weapon, situation, keywords, attackEffects, targetEffects } = context;
	const strength = Math.max(
		1,
		weapon.profile.strength +
			sumValues([...attackEffects, ...targetEffects], "strength"),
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
	});
}

function resolveDefence(
	context: Context,
	group: TargetGroup,
	offence: Offence,
): ResolvedDefence {
	const { weapon, situation, target, attackEffects } = context;
	const own = getContext(weapon, situation, {
		...target,
		effects: [...target.effects, ...group.effects],
	}).targetEffects;

	const toughness = Math.max(
		1,
		group.toughness +
			sumValues(own, "toughness") +
			sumValues(attackEffects, "targetToughness"),
	);
	const save = getSave(group.save, own, sumValues(attackEffects, "targetSave"));
	const ap = Math.max(
		0,
		weapon.profile.ap + sumValues([...attackEffects, ...own], "ap"),
	);
	const feelNoPain = Math.min(NEVER, ...getValues(own, "feelNoPain"));

	const defence: Rolls = {
		wound: resolveWound(context, toughness),
		save: getCheck({
			required: Math.min(save + ap, ...getValues(own, "invulnerable")),
			modifier: 0,
			critical: NEVER,
			reroll: getReroll(own, "rerollSaves"),
		}),
		damageReduction: -sumValues(own, "damage"),
		halfDamage: hasEffect(own, "halfDamage"),
		feelNoPain,
		mortalFeelNoPain: Math.min(
			feelNoPain,
			...getValues(own, "mortalFeelNoPain"),
		),
	};
	return {
		...defence,
		...weighAttack(offence, defence, group.wounds, {
			hit: getBest(attackEffects, "substituteHit"),
			wound: getBest(attackEffects, "substituteWound"),
			damage: getBest(attackEffects, "substituteDamage"),
			save: getBest(own, "substituteSave"),
		}),
		rerolls: getLimitedRerolls(attackEffects),
		rerollSave:
			getLimitedRerolls(own).find(({ key }) => key === "save")?.count ?? 0,
		zeroUnsavedDamage: sumValues(own, "zeroUnsavedDamage"),
		zeroFirstUnsavedDamage: sumValues(own, "zeroFirstUnsavedDamage"),
	};
}

/** The Save of a model with everything that changes it, as the number that it has to roll. */
function getSave(base: number, own: Effect[], change: number): number {
	const effects = own
		.filter((effect) => effect.type === "save")
		// How far one that has a limit can improve it depends on all of the others.
		.sort((a, b) => (a.best ? 1 : 0) - (b.best ? 1 : 0));
	let save = base - change;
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
	| "rerolls"
	| "rerollSave"
	| "gains"
	| "zeroUnsavedDamage"
	| "zeroFirstUnsavedDamage"
	| "unsavedDamage"
>;

/**
 * Works out what an allocated attack is worth, and the dice that replace rolls and the limited re-rolls, in the wounds
 * that a model loses on average. That decides where each side uses them.
 * @param values The value of the die that replaces each roll, or 0 if there's none.
 */
function weighAttack(
	offence: Offence,
	defence: Rolls,
	wounds: number,
	values: Record<SubstitutedRoll, number>,
): Pick<ResolvedDefence, "substitutes" | "gains" | "unsavedDamage"> {
	const inflict = (damage: number) => averageLoss(damage, defence, wounds);
	const unsaved = averageDamage(offence, inflict);
	const danger = (1 - getChances(defence.save).success) * unsaved;
	const devastating = averageDamage(offence, (damage) =>
		averageLoss(damage, defence, wounds, true),
	);
	const criticalWound = offence.devastatingWounds ? devastating : danger;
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
	return { substitutes, gains, unsavedDamage: unsaved };
}

const LIMITED_ROLLS: LimitedRoll[] = [
	"attacks",
	"hit",
	"wound",
	"damage",
	"save",
];

/**
 * The limited re-rolls among these effects, of which those for the same rolls add up. Those for the fewest rolls come
 * first, because the others are more useful later.
 */
function getLimitedRerolls(effects: Effect[]): LimitedReroll[] {
	const rerolls = new Map<string, LimitedReroll>();
	for (const effect of effects) {
		if (effect.type !== "limitedReroll" || effect.value <= 0) continue;

		const rolls = LIMITED_ROLLS.filter((roll) => effect.rolls.includes(roll));
		const key = rolls.join("/");
		const count = (rerolls.get(key)?.count ?? 0) + effect.value;
		rerolls.set(key, { key, rolls, count });
	}
	return [...rerolls.values()].sort((a, b) => a.rolls.length - b.rolls.length);
}

/** What re-rolling a failed roll gains, or 0 if the failed rolls are all re-rolled anyway. */
function getRerollGain(check: Check, success: number, critical: number) {
	if (check.rerollUpTo >= check.minimum - 1) return 0;
	return getAverage({ ...check, rerollUpTo: 0 }, success, critical);
}

/**
 * The wounds that a model loses on average to an attack with this damage.
 * @param wounds The most that it can lose.
 * @param isMortal Whether they're mortal wounds, which can't be reduced.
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
	const inflicted = isMortal
		? damage * getSuffered(defence.mortalFeelNoPain)
		: reduceDamage(damage, defence) * getSuffered(defence.feelNoPain);
	return Math.min(wounds, inflicted);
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
}): Check {
	const modifier = clamp(roll.modifier, -1, 1);
	// An unmodified 1 always fails and a critical always succeeds.
	const minimum = clamp(roll.required - modifier, 2, roll.critical);
	const rerollUpTo = {
		none: 0,
		ones: 1,
		onesAndTwos: Math.min(2, minimum - 1),
		failed: minimum - 1,
		nonCritical: roll.critical - 1,
	}[roll.reroll ?? "none"];

	return { minimum, critical: roll.critical, rerollUpTo };
}

/** Re-rolls any result below the average, or only the lowest possible one. */
function getDamageReroll(damage: Dice, reroll: Reroll | null): number {
	if (!reroll || damage.count === 0) return 0;
	if (reroll === "ones") return damage.count + damage.bonus;
	return Math.ceil(averageDice(damage)) - 1;
}

/** The chance that a check succeeds and the chance that it's a critical, after re-rolls. */
export function getChances({ minimum, critical, rerollUpTo }: Check) {
	function getChance(lowest: number): number {
		const kept = Math.max(lowest, rerollUpTo + 1);
		return (NEVER - kept + (rerollUpTo * (NEVER - lowest)) / 6) / 6;
	}
	return { success: getChance(minimum), critical: getChance(critical) };
}

/** The chance that a check fails and can still be re-rolled, because no other rule has re-rolled it. */
export function getOpenFailures({ minimum, rerollUpTo }: Check): number {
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
	type: "rerollHits" | "rerollWounds" | "rerollDamage" | "rerollSaves",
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
