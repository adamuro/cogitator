import type {
	Ability,
	ListedAbility,
	Unit,
	UnitAbility,
} from "@/catalogue/types";
import type {
	Condition,
	Effect,
	LimitedRoll,
	MortalDice,
	Reroll,
} from "@/simulation/effects";
import type { AttackType, Situation } from "@/simulation/types";

export const ATTACK_TYPES: Record<AttackType, string> = {
	ranged: "Shooting",
	melee: "Fighting",
};

export const SITUATIONS: Record<keyof Situation, string> = {
	halfRange: "Within half range",
	steady: 'Moved 3" or less',
	stationary: "Stationary",
	charged: "Charged",
	cover: "In cover",
	plungingFire: "Plunging fire",
	attackerEngaged: "Engaged",
	engagedElsewhere: "With another unit",
	targetEngaged: "Engaged",
	snapShooting: "Overwatch",
	indirect: "Target not visible",
	spotted: "Spotted by a friendly unit",
};

/** What each fact does, for players who don't remember the rule. */
export const SITUATION_HINTS: Record<keyof Situation, string> = {
	halfRange: "Rapid Fire and Melta get their bonus",
	steady:
		"Heavy weapons get +1 to hit, unless the unit is engaged or was set up this turn",
	stationary: "The unit didn't move at all, which some rules need",
	charged: "Lance weapons get +1 to wound, and rules for charging units work",
	cover: "Ranged attacks get −1 BS, unless they Ignore Cover",
	plungingFire: "Shooting down from high terrain gives +1 BS",
	attackerEngaged:
		"Only Close-Quarters weapons can shoot. Monsters and Vehicles can use all but Blast weapons, with −1 to hit",
	engagedElsewhere:
		"The unit isn't engaged with the target, so Blast weapons can shoot too",
	targetEngaged:
		"With another unit of the attacker's army: −1 to hit, and Blast weapons can't shoot at it",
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

/** The skill that each type of attack uses. */
const SKILLS: Record<AttackType, string> = { ranged: "BS", melee: "WS" };
/** The effects whose description names that skill. */
const SKILL_EFFECTS: Effect["type"][] = [
	"skill",
	"newSkill",
	"ignoreSkillModifiers",
];

/**
 * Describes the effects of an ability together, without saying anything twice. Re-rolls of one roll of each kind
 * that apply at the same time are one description, such as "Re-roll one hit and one wound roll when shooting", and so
 * are modifiers that the attacks ignore, such as "Ignore negative hit and wound modifiers".
 */
export function describeEffects(effects: Effect[]): string {
	const ignored = new Map<string, string[]>();
	for (const effect of effects) {
		const key = JSON.stringify(effect.when ?? {});
		const name = getIgnored(effect);
		if (name) ignored.set(key, [...(ignored.get(key) ?? []), name]);
	}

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
		if (getIgnored(effect)) {
			const names = ignored.get(JSON.stringify(effect.when ?? {})) ?? [];
			return [
				`Ignore negative ${listNames([...new Set(names)])} modifiers`,
				...describeCondition(effect.when),
			].join(" ");
		}
		const rolls = rerolls.get(getKey(effect) ?? "");
		if (effect.type !== "limitedReroll" || !rolls || rolls.size < 2) {
			return describeEffect(effect);
		}
		const each = [...rolls].map(
			(roll) => `${NUMBERS[effect.value] ?? effect.value} ${roll}`,
		);
		return [
			`Re-roll ${listNames(each)} ${effect.value === 1 ? "roll" : "rolls"}`,
			...describeCondition(effect.when),
		].join(" ");
	});
	return [...new Set(descriptions)].join(", ");
}

/** What an effect ignores the negative modifiers of, if that's what it does. */
function getIgnored({ type, when }: Effect): string | undefined {
	switch (type) {
		case "ignoreHitModifiers":
			return "hit";
		case "ignoreSkillModifiers":
			return getSkill(when);
		case "ignoreWoundModifiers":
			return "wound";
		case "ignoreStrengthModifiers":
			return "strength";
		case "ignoreApModifiers":
			return "AP";
		case "ignoreDamageModifiers":
			return "damage";
	}
}

/** The skill of the attacks that an effect is for, which are all of them unless it says otherwise. */
function getSkill({ attack }: Condition = {}): string {
	return attack ? SKILLS[attack] : "BS/WS";
}

/** Lists names such as "hit, BS/WS and wound". */
function listNames(names: string[]): string {
	return names.length > 1
		? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
		: names.join("");
}

/**
 * Describes the abilities of an enhancement or a stratagem together, with the alternatives among them, such as "Lethal
 * Hits in melee or Sustained Hits 1 in melee". What's only for one weapon comes after the rest.
 */
export function describeAbilities(
	abilities: Pick<UnitAbility, "effects" | "weapon" | "alternative">[],
): string {
	const others = abilities.filter(
		({ alternative, weapon }) => !alternative && !weapon,
	);
	const limited = abilities.filter(
		({ alternative, weapon }) => !alternative && weapon,
	);
	const choices = abilities
		.filter(({ alternative }) => alternative)
		.map(({ effects }) => describeEffects(effects));
	const or = choices.some((choice) => choice.includes(",")) ? ", or " : " or ";
	return [
		describeEffects(others.flatMap(({ effects }) => effects)),
		...limited.map(describeAbility),
		[...new Set(choices)].join(or),
	]
		.filter(Boolean)
		.join(", ");
}

/**
 * Makes the names of abilities comparable: "Psychic Hood (Psychic)" is the "Psychic Hood" that the app uses, and
 * "Damaged: 1-4 wounds remaining" and "Damaged 5" are its "Damaged".
 */
function toAbilityKey(name: string): string {
	return name
		.replace(/\(.*?\)/g, "")
		.replace(/^Damaged\b.*/, "Damaged")
		.replace(/[^\p{Letter}\d]/gu, "")
		.toLowerCase();
}

/**
 * What the app uses of abilities that aren't among those of a unit, since it has them elsewhere, such as in the weapons,
 * or whose effects would only repeat their name, as those of Stealth would.
 */
const ELSEWHERE: Record<ListedAbility["kind"], Record<string, string>> = {
	core: {
		Leader: "Can join a unit",
		Stealth: "Benefit of cover, even against Ignores Cover",
		Support: "Can join a unit",
	},
	faction: { "Acts of Faith": "Miracle dice in place of rolls" },
	datasheet: {
		"Attached Unit": "Characters can join it",
		"DS8 Support Turret": "Adds a weapon",
		"MV15 Gun Drone": "Adds a weapon",
	},
	wargear: {
		Conversion: "Critical hits on 4+ beyond half range",
		"Recon Drone": "Adds a weapon",
	},
};

/** The rules of a unit that its full profile is about. */
type Rules = Pick<Unit, "abilities" | "wargear" | "armyRules" | "uncounted">;

/** The abilities that a datasheet lists, by whether they count. */
interface SortedAbilities {
	/** With what the app uses of them. */
	counted: (ListedAbility & { description: string })[];
	/** With whether they could change a fight, as far as the import can tell. */
	others: (ListedAbility & { matters: boolean })[];
}

/**
 * Tells the abilities of a datasheet that count from the others. Both keep its order, except that the others start with
 * those that could change a fight.
 */
export function sortListedAbilities(
	rules: Rules,
	abilities: ListedAbility[],
): SortedAbilities {
	const missed = new Set(
		rules.uncounted?.map(({ name }) => toAbilityKey(name)),
	);
	const counted: SortedAbilities["counted"] = [];
	const others: SortedAbilities["others"] = [];
	for (const ability of abilities) {
		const description = describeListedAbility(rules, ability);
		if (description) counted.push({ ...ability, description });
		else {
			const matters = missed.has(toAbilityKey(ability.name));
			others.push({ ...ability, matters });
		}
	}
	others.sort((a, b) => Number(b.matters) - Number(a.matters));
	return { counted, others };
}

/** Describes what the app uses of an ability that a datasheet lists, in the app's own words, if it counts. */
function describeListedAbility(
	{ abilities, wargear = [], armyRules = [] }: Rules,
	{ kind, name }: ListedAbility,
): string | undefined {
	const [, feelNoPain] = name.match(/^Feel No Pain (\d\+)$/) ?? [];
	if (feelNoPain) return `Ignores lost wounds on ${feelNoPain}`;
	const elsewhere = ELSEWHERE[kind][name];
	if (elsewhere) return elsewhere;

	const key = toAbilityKey(name);
	const isIt = (other: { name: string }) => toAbilityKey(other.name) === key;
	const own = [
		...abilities.filter(isIt),
		...wargear.filter(isIt).flatMap((item) => item.abilities),
	];
	const descriptions = [
		describeAbilities(own.filter(({ characters }) => !characters)),
		...own.filter(({ characters }) => characters).map(describeAbility),
		...armyRules.filter(isIt).map((rule) => describeAbilities(rule.abilities)),
	].filter(Boolean);
	return [...new Set(descriptions)].join(", ") || undefined;
}

/** Describes an ability, with the weapons or the characters that it's for if it isn't for all of the unit. */
export function describeAbility({
	effects,
	weapon,
	characters,
}: Pick<Ability, "effects" | "weapon" | "characters">): string {
	if (characters) return `${describeEffects(effects)} for attached characters`;
	if (!weapon) return describeEffects(effects);
	// The weapon already says whether it's for shooting or fighting, unless that decides what the effect is called.
	const description = describeEffects(
		effects.map((effect) =>
			SKILL_EFFECTS.includes(effect.type)
				? effect
				: { ...effect, when: { ...effect.when, attack: undefined } },
		),
	);
	return `${description} with ${listNames(weapon.toLowerCase().split("/"))}`;
}

/** "+1 BS" already says that it's for shooting, as cover and being engaged always are, and mortal wounds aren't attacks. */
const CLEAR_EFFECTS: Effect["type"][] = [
	"skill",
	"newSkill",
	"cover",
	"stealth",
	"noCover",
	"mortalWounds",
	"noEngagedPenalty",
	"engagedBlast",
];

/** Describes a modifier in a few words, such as "+1 to hit in melee". */
export function describeEffect(effect: Effect): string {
	const when = CLEAR_EFFECTS.includes(effect.type)
		? { ...effect.when, attack: undefined }
		: effect.when;
	return [
		getDescription(effect),
		...describeCondition(when, effect.type === "feelNoPain"),
	].join(" ");
}

function getDescription(effect: Effect): string {
	switch (effect.type) {
		case "hitRoll":
			return `${withSign(effect.value)} to hit`;
		case "woundRoll":
			return `${withSign(effect.value)} to wound`;
		case "skill":
			return `${withSign(effect.value)} ${getSkill(effect.when)}`;
		case "newSkill":
			return `${getSkill(effect.when)} ${effect.value}+`;
		case "newAttacks":
			return `${effect.value} attacks`;
		case "newAp":
			return `AP-${effect.value}`;
		case "newDamage":
			return `Damage ${effect.value}`;
		case "newSave":
			return `${effect.value}+ save`;
		case "ap":
			return `${withSign(effect.value)} AP`;
		case "attacks":
		case "strength":
		case "damage":
		case "toughness":
		case "wounds":
			return `${withSign(effect.value)} ${effect.type}`;
		case "save":
			return [
				`${withSign(effect.value)} save`,
				effect.best ? `(no better than ${effect.best}+)` : "",
			]
				.filter(Boolean)
				.join(" ");
		case "criticalHits":
			return `Critical hits on ${effect.value}+`;
		case "criticalWounds":
			return `Critical wounds on ${effect.value}+`;
		case "onlyCriticalHits":
			return "Every hit is a critical hit";
		case "onlyCriticalWounds":
			return "Every wound is a critical wound";
		case "lowestHit":
			return `Only hit on unmodified ${effect.value}+`;
		case "snapHits":
			return `Overwatch hits on ${effect.value}+`;
		case "rerollAttacks":
			return "Re-roll the number of attacks";
		case "rerollHits":
			return describeReroll("hit", effect.value);
		case "rerollWounds":
			return describeReroll("wound", effect.value);
		case "rerollDamage":
			return describeReroll("damage", effect.value);
		case "rerollSaves":
			return describeReroll("save", effect.value);
		case "rerollInvulnerableSaves":
			return describeReroll("invulnerable save", effect.value);
		case "limitedReroll":
			return `Re-roll ${describeLimitedRolls(effect.value, effect.rolls)}`;
		case "changeToSix":
			return `Change ${describeLimitedRolls(effect.value, effect.rolls)} to ${effect.value === 1 ? "a 6" : "6s"}`;
		case "mortalWounds":
			return describeMortalWounds(effect);
		case "keyword":
			return formatKeyword(effect.value);
		case "lostKeyword":
			return `No ${formatKeyword(effect.value)}`;
		case "ignoreHitModifiers":
		case "ignoreSkillModifiers":
		case "ignoreWoundModifiers":
		case "ignoreStrengthModifiers":
		case "ignoreApModifiers":
		case "ignoreDamageModifiers":
			return `Ignore negative ${getIgnored(effect)} modifiers`;
		case "noEngagedPenalty":
			return "No penalty while engaged";
		case "engagedBlast":
			return "Blast at close quarters";
		case "hazardRoll":
			return `${withSign(effect.value)} to hazard rolls`;
		case "rerollHazards":
			return "Re-roll hazard rolls";
		case "targetToughness":
			return `${withSign(effect.value)} target toughness`;
		case "targetSave":
			return `${withSign(effect.value)} target save`;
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
		case "stealth":
			return "Stealth";
		case "noCover":
			return "Target has no cover";
		case "substituteHit":
			return `One hit roll of ${effect.value}`;
		case "substituteWound":
			return `One wound roll of ${effect.value}`;
		case "substituteDamage":
			return `One damage roll of ${effect.value}`;
		case "substituteSave":
			return `One save roll of ${effect.value}`;
		case "zeroDamage":
			return `Damage 0 for ${effect.value} ${effect.value === 1 ? "attack" : "attacks"}`;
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

/** The dice of a rule that depend on the unit or its target, for where it isn't known. */
const MORTAL_WOUND_DICE: Record<MortalDice, string> = {
	models: "1D6 per model",
	part: "1D6 per model",
	targets: "1D6 per enemy model",
	toughness: "1D6 per point of Toughness",
	wounds: "1D6 per wound",
};

/** Describes dice for mortal wounds, and what they can do to the unit itself. */
function describeMortalWounds({
	dice,
	value,
	wounds = "1",
	more = [],
	max,
	backfire = 0,
	ownWounds = "1",
}: Extract<Effect, { type: "mortalWounds" }>): string {
	const each = dice === 1 ? "on" : "for each";
	const rolls =
		typeof dice === "number" ? `${dice}D6` : MORTAL_WOUND_DICE[dice];
	const results = [
		{ roll: value, wounds },
		...more.map(({ value: roll, wounds }) => ({ roll, wounds })),
	];
	return [
		describeMortalResults(results, dice === 1 ? undefined : rolls),
		max ? ` (up to ${max})` : "",
		backfire >= 6 ? `, and ${ownWounds} to this unit` : "",
		backfire > 0 && backfire < 6
			? `, and ${ownWounds === "1" ? "one" : ownWounds} to this unit ${each} ${backfire === 1 ? "1" : `1-${backfire}`}`
			: "",
	].join("");
}

/**
 * Describes the mortal wounds that a dice inflicts from each result on, such as "D3 mortal wounds on 2+, D3+3 on 6+".
 * @param dice The dice if there are several, such as in "6D6, a mortal wound for each 4+".
 */
export function describeMortalResults(
	results: { roll: number; wounds: string }[],
	dice?: string,
): string {
	const one = dice ? "a" : "A";
	const descriptions = results.map(({ roll, wounds }, index) => {
		const name =
			wounds === "1" ? `${one} mortal wound` : `${wounds} mortal wounds`;
		const amount = index > 0 ? wounds : name;
		return roll > 1 ? `${amount} ${dice ? "for each" : "on"} ${roll}+` : amount;
	});
	return [...(dice ? [dice] : []), ...descriptions].join(", ");
}

/** Every kind of roll that the attacker makes. */
const ATTACKER_ROLLS: LimitedRoll[] = ["attacks", "hit", "wound", "damage"];

/** Describes the rolls that a side can change a few of, such as "one hit or wound roll" or "4 hit rolls". */
function describeLimitedRolls(count: number, rolls: LimitedRoll[]): string {
	if (ATTACKER_ROLLS.every((roll) => rolls.includes(roll))) {
		return `${NUMBERS[count] ?? count} ${count === 1 ? "roll" : "rolls"} of any kind`;
	}
	const kinds =
		rolls.length > 1
			? `${rolls.slice(0, -1).join(", ")} or ${rolls.at(-1)}`
			: rolls.join("");
	return `${NUMBERS[count] ?? count} ${kinds} ${count === 1 ? "roll" : "rolls"}`;
}

/** @param isDefence Whether the condition is about the attacks that target the unit. */
function describeCondition(when: Condition = {}, isDefence = false): string[] {
	const target = when.target?.replace(/^NON-/, "");
	const weapon = when.weapon?.replace(/^NON-/, "");
	return [
		when.criticalWound ? "on critical wounds" : "",
		when.attack === "melee" ? "in melee" : "",
		when.attack === "ranged" ? "when shooting" : "",
		when.psychic && isDefence ? "against psychic attacks" : "",
		when.psychic && !isDefence ? "with psychic weapons" : "",
		when.psychic === false ? "except psychic attacks" : "",
		weapon
			? `${weapon === when.weapon ? "with" : "except with"} ${formatKeyword(weapon)} weapons`
			: "",
		when.situation ? CONDITIONS[when.situation] : "",
		when.stronger ? "if Strength is higher than Toughness" : "",
		when.damage === undefined ? "" : `against Damage ${when.damage} attacks`,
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
