import type { UnitAbility } from "@/catalogue/types";
import type {
	Condition,
	Effect,
	LimitedRoll,
	Reroll,
} from "@/simulation/effects";
import type { AttackType, Situation } from "@/simulation/types";

export const ATTACK_TYPES: Record<AttackType, string> = {
	ranged: "Shooting",
	melee: "Fighting",
};

export const SITUATIONS: Record<keyof Situation, string> = {
	halfRange: "Within half range",
	stationary: "Stationary",
	charged: "Charged",
	cover: "In cover",
	plungingFire: "Plunging fire",
	engaged: "Engaged",
	snapShooting: "Overwatch",
	indirect: "Target not visible",
	spotted: "Spotted by a friendly unit",
};

/** What each fact does, for players who don't remember the rule. */
export const SITUATION_HINTS: Record<keyof Situation, string> = {
	halfRange: "Rapid Fire and Melta get their bonus",
	stationary: "The unit didn't move, so Heavy weapons get +1 to hit",
	charged: "Lance weapons get +1 to wound",
	cover: "Ranged attacks get −1 BS, unless they Ignore Cover",
	plungingFire: "Shooting down from high terrain gives +1 BS",
	engaged:
		"The attacker or its target is in Engagement Range: −1 to hit, except with Close-Quarters",
	snapShooting: "Only unmodified 6s hit",
	indirect:
		"Indirect Fire at a target that can't be seen: only 6s hit, and the target has cover",
	spotted: "With Stationary, Indirect Fire hits on 4+ instead of only on 6s",
};

const CONDITIONS: Record<NonNullable<Condition["situation"]>, string> = {
	charged: "after charging",
	stationary: "when stationary",
	halfRange: "within half range",
};

/**
 * Describes the effects of an ability together, without saying anything twice. Re-rolls of one roll of each kind
 * that apply at the same time are one description, such as "Re-roll one hit and one wound roll when shooting".
 */
export function describeEffects(effects: Effect[]): string {
	const getKey = (effect: Effect) =>
		effect.type === "limitedReroll" && effect.rolls.length === 1
			? JSON.stringify([effect.value, effect.when ?? {}])
			: undefined;
	const rerolls = new Map<string, Set<LimitedRoll>>();
	for (const effect of effects) {
		const key = getKey(effect);
		if (key === undefined || effect.type !== "limitedReroll") continue;
		rerolls.set(key, new Set([...(rerolls.get(key) ?? []), ...effect.rolls]));
	}

	const descriptions = effects.map((effect) => {
		const rolls = rerolls.get(getKey(effect) ?? "");
		if (effect.type !== "limitedReroll" || !rolls || rolls.size < 2) {
			return describeEffect(effect);
		}
		const each = [...rolls].map(
			(roll) => `${NUMBERS[effect.value] ?? effect.value} ${roll}`,
		);
		return [
			`Re-roll ${each.slice(0, -1).join(", ")} and ${each.at(-1)} ${effect.value === 1 ? "roll" : "rolls"}`,
			...describeCondition(effect.when),
		].join(" ");
	});
	return [...new Set(descriptions)].join(", ");
}

/**
 * Describes the abilities of an enhancement together, with the alternatives among them, such as "Lethal Hits in melee
 * or Sustained Hits 1 in melee".
 */
export function describeAbilities(abilities: UnitAbility[]): string {
	const others = abilities.filter(({ alternative }) => !alternative);
	const choices = abilities
		.filter(({ alternative }) => alternative)
		.map(({ effects }) => describeEffects(effects));
	const or = choices.some((choice) => choice.includes(",")) ? ", or " : " or ";
	return [
		describeEffects(others.flatMap(({ effects }) => effects)),
		[...new Set(choices)].join(or),
	]
		.filter(Boolean)
		.join(", ");
}

/** Describes a modifier in a few words, such as "+1 to hit in melee". */
export function describeEffect(effect: Effect): string {
	return [
		getDescription(effect),
		...describeCondition(effect.when, effect.type === "feelNoPain"),
	].join(" ");
}

function getDescription(effect: Effect): string {
	switch (effect.type) {
		case "hitRoll":
			return `${withSign(effect.value)} to hit`;
		case "woundRoll":
			return `${withSign(effect.value)} to wound`;
		case "skill":
			return `${withSign(effect.value)} BS/WS`;
		case "ap":
			return `${withSign(effect.value)} AP`;
		case "attacks":
		case "strength":
		case "damage":
		case "toughness":
		case "save":
		case "wounds":
			return `${withSign(effect.value)} ${effect.type}`;
		case "criticalHits":
			return `Critical hits on ${effect.value}+`;
		case "criticalWounds":
			return `Critical wounds on ${effect.value}+`;
		case "rerollHits":
			return describeReroll("hit", effect.value);
		case "rerollWounds":
			return describeReroll("wound", effect.value);
		case "rerollDamage":
			return describeReroll("damage", effect.value);
		case "rerollSaves":
			return describeReroll("save", effect.value);
		case "limitedReroll":
			return describeLimitedReroll(effect.value, effect.rolls);
		case "keyword":
			return formatKeyword(effect.value);
		case "ignoreHitModifiers":
			return "Ignore negative hit modifiers";
		case "ignoreSkillModifiers":
			return "Ignore negative BS/WS modifiers";
		case "invulnerable":
			return `${effect.value}+ invulnerable save`;
		case "feelNoPain":
			return `Feel No Pain ${effect.value}+`;
		case "mortalFeelNoPain":
			return `Feel No Pain ${effect.value}+ against mortal wounds`;
		case "halfDamage":
			return "Half damage";
		case "cover":
			return "Benefit of cover";
		case "substituteHit":
			return `One hit roll of ${effect.value}`;
		case "substituteWound":
			return `One wound roll of ${effect.value}`;
		case "substituteDamage":
			return `One damage roll of ${effect.value}`;
		case "substituteSave":
			return `One save roll of ${effect.value}`;
		case "zeroUnsavedDamage":
			return `Damage 0 for ${effect.value} failed ${effect.value === 1 ? "save" : "saves"}`;
		case "zeroFirstUnsavedDamage":
			return effect.value === 1
				? "Damage 0 for the first failed save"
				: `Damage 0 for the first ${effect.value} failed saves`;
	}
}

function describeReroll(roll: string, reroll: Reroll): string {
	if (reroll === "ones") return `Re-roll ${roll} rolls of 1`;
	if (reroll === "onesAndTwos") return `Re-roll ${roll} rolls of 1 and 2`;
	if (reroll === "nonCritical") return `Re-roll non-critical ${roll} rolls`;
	return `Re-roll ${roll} rolls`;
}

const NUMBERS = ["", "one", "two", "three"];

/** Describes a few re-rolls, such as "Re-roll one hit or wound roll" or "Re-roll 4 hit rolls". */
function describeLimitedReroll(count: number, rolls: LimitedRoll[]): string {
	const kinds =
		rolls.length > 1
			? `${rolls.slice(0, -1).join(", ")} or ${rolls.at(-1)}`
			: rolls.join("");
	return `Re-roll ${NUMBERS[count] ?? count} ${kinds} ${count === 1 ? "roll" : "rolls"}`;
}

/** @param isDefence Whether the condition is about the attacks that target the unit. */
function describeCondition(when: Condition = {}, isDefence = false): string[] {
	const target = when.target?.replace(/^NON-/, "");
	return [
		when.attack === "melee" ? "in melee" : "",
		when.attack === "ranged" ? "when shooting" : "",
		when.psychic && isDefence ? "against psychic attacks" : "",
		when.psychic && !isDefence ? "with psychic weapons" : "",
		when.psychic === false ? "except psychic attacks" : "",
		when.weapon ? `with ${formatKeyword(when.weapon)} weapons` : "",
		when.situation ? CONDITIONS[when.situation] : "",
		when.stronger ? "if Strength is higher than Toughness" : "",
		target
			? `${target === when.target ? "against" : "except against"} ${formatKeyword(target)}`
			: "",
	].filter(Boolean);
}

/** Turns "ANTI-VEHICLE 4+" into "Anti-Vehicle 4+", but keeps dice such as "D3". */
export function formatKeyword(keyword: string): string {
	return keyword
		.toLowerCase()
		.replace(/(^|[ /-])[a-z]/g, (start) => start.toUpperCase());
}

function withSign(value: number): string {
	return value > 0 ? `+${value}` : `${value}`;
}
