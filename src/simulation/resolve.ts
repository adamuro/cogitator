import { type Dice, averageDice, fixed, parseDice } from "./dice";
import type { Effect, EffectType, Reroll } from "./effects";
import { countModels } from "./groups";
import {
	type Keyword,
	type KeywordName,
	hasAbility,
	matchesKeywords,
	parseKeyword,
} from "./keywords";
import type { AttackingWeapon, Situation, Target, TargetGroup } from "./types";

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
}

export interface ResolvedWeapon {
	id: string;
	count: number;
	attacks: Dice;
	/** Attacks each weapon gains from Rapid Fire, Blast and Cleave. */
	extraAttacks: Dice[];
	/** Null when the weapon hits automatically. */
	hit: Check | null;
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

/** Works out everything that can be known about a weapon's attacks before rolling dice. */
export function resolveWeapon(
	weapon: AttackingWeapon,
	situation: Situation,
	target: Target,
): ResolvedWeapon {
	const context = getContext(weapon, situation, target);
	const { keywords, attackEffects, targetEffects } = context;
	const { profile } = weapon;

	const defences = target.groups.map((group) => resolveDefence(context, group));
	const devastatingWounds = hasKeyword(keywords, "DEVASTATING WOUNDS");
	const meltaDamage = situation.halfRange
		? getKeywordValue(keywords, "MELTA").bonus
		: 0;
	const damage = addBonus(
		parseDice(profile.damage),
		sumValues(attackEffects, "damage") + meltaDamage,
	);

	return {
		id: weapon.id,
		count: weapon.count,
		attacks: addBonus(
			parseDice(profile.attacks),
			sumValues([...attackEffects, ...targetEffects], "attacks"),
		),
		extraAttacks: getExtraAttacks(context),
		hit:
			profile.skill === undefined || hasKeyword(keywords, "TORRENT")
				? null
				: resolveHit(context, profile.skill),
		sustainedHits: hasKeyword(keywords, "SUSTAINED HITS")
			? getKeywordValue(keywords, "SUSTAINED HITS")
			: null,
		lethalHits:
			hasKeyword(keywords, "LETHAL HITS") &&
			!(devastatingWounds && isWoundRollBetter(defences[0])),
		devastatingWounds,
		precision: hasKeyword(keywords, "PRECISION"),
		damage,
		rerollDamageUpTo: getDamageReroll(
			damage,
			getReroll(attackEffects, "rerollDamage"),
		),
		defences,
	};
}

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
			(!when.psychic || psychic)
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
		weapon.profile.strength + sumValues(attackEffects, "strength"),
	);
	const effects = [...attackEffects, ...targetEffects].filter(
		({ when }) => !when?.stronger || strength > toughness,
	);
	const charged = situation.charged && hasKeyword(keywords, "LANCE");

	return getCheck({
		required: getWoundRoll(strength, toughness),
		modifier: sumValues(effects, "woundRoll") + (charged ? 1 : 0),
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

function resolveDefence(context: Context, group: TargetGroup): ResolvedDefence {
	const { weapon, situation, target, attackEffects } = context;
	const own = getContext(weapon, situation, {
		...target,
		effects: [...target.effects, ...group.effects],
	}).targetEffects;

	const toughness = Math.max(1, group.toughness + sumValues(own, "toughness"));
	const save = Math.max(2, group.save - sumValues(own, "save"));
	const ap = Math.max(
		0,
		weapon.profile.ap + sumValues([...attackEffects, ...own], "ap"),
	);
	const feelNoPain = Math.min(NEVER, ...getValues(own, "feelNoPain"));

	return {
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
	const order: Reroll[] = ["nonCritical", "failed", "ones"];
	return order.find((reroll) => rerolls.includes(reroll)) ?? null;
}

function addBonus(dice: Dice, bonus: number): Dice {
	return { ...dice, bonus: dice.bonus + bonus };
}

function clamp(value: number, minimum: number, maximum: number): number {
	return Math.min(Math.max(value, minimum), maximum);
}
