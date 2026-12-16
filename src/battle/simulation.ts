import { isNamed } from "@/catalogue/keywords";
import type { Ability } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import {
	fitsWeapon,
	hasAbility,
	type KeywordName,
	matchesKeywords,
	parseKeyword,
} from "@/simulation/keywords";
import { simulate } from "@/simulation/simulate";
import type {
	Attack,
	AttackingWeapon,
	AttackType,
	Fight,
	Situation,
	Target,
	TargetGroup,
} from "@/simulation/types";
import { getModelId } from "./amounts";
import { addArmyRules } from "./army-rules";
import { addDetachments, NO_DETACHMENTS } from "./detachments";
import {
	canShoot,
	drawSidearms,
	getOwner,
	isBig,
	isCloseFight,
	settleEngagement,
} from "./engagement";
import { addEnhancement } from "./enhancements";
import { getMortalWounds } from "./mortal-wounds";
import { addStratagem, getImplied } from "./stratagems";
import type {
	Battle,
	BattleAbility,
	BattleDetachment,
	BattleModel,
	BattleUnit,
	BattleWargear,
	BattleWeapon,
} from "./types";
import { getWeaponCount, isForModel, sortByPart } from "./unit";
import { getBearers, getWargearAbilities } from "./wargear";

/** A Hazardous weapon hurts the unit that uses it if a roll is this low. */
const HAZARD_ROLL = 2;

/** A squad of Space Marines. */
const TYPICAL_TARGET: Target = {
	groups: [
		{
			id: "typical",
			models: 10,
			toughness: 4,
			wounds: 2,
			save: 3,
			character: false,
			attached: false,
			effects: [],
		},
	],
	keywords: [],
	effects: [],
};

/** Units can shoot before they fight, so they have to be this much better at fighting to prefer it. */
const MELEE_ADVANTAGE = 1.5;

/** A difference this small comes from rounding. */
const TIE = 1e-9;

export const NO_SITUATION: Situation = {
	halfRange: false,
	steady: false,
	stationary: false,
	charged: false,
	cover: false,
	plungingFire: false,
	attackerEngaged: false,
	engagedElsewhere: false,
	targetEngaged: false,
	snapShooting: false,
	indirect: false,
	spotted: false,
};

/**
 * Everything that's true of a fight: what the player says, what the attacker's stratagem needs, and what follows from
 * that. What makes no difference to these units isn't true.
 */
export function getFightFacts({
	attacker,
	defender,
	attackType,
	situation,
	stratagems,
}: Pick<
	Battle,
	"attacker" | "defender" | "attackType" | "situation" | "stratagems"
>): Situation {
	const facts = {
		...situation,
		...getImplied(stratagems.attacker, attackType),
	};
	if (attackType === "melee" || !attacker || !defender) {
		return {
			...facts,
			attackerEngaged: false,
			engagedElsewhere: false,
			targetEngaged: false,
		};
	}
	return {
		...settleEngagement(facts, attacker, defender),
		plungingFire: facts.plungingFire && canPlunge(attacker, defender),
	};
}

/** Returns what has to be simulated, or null if nothing can happen. */
export function getFight(battle: Battle): Fight | null {
	const {
		attacker,
		defender,
		attackType,
		stratagems,
		detachments = NO_DETACHMENTS,
	} = battle;
	if (!attacker || !defender) return null;

	const target = getTarget(
		addStratagem(
			addRules(defender, detachments.defender),
			stratagems.defender,
			"defender",
			attackType,
		),
	);
	const attack = getAttack(
		addStratagem(
			addRules(attacker, detachments.attacker),
			stratagems.attacker,
			"attacker",
			attackType,
		),
		attackType,
		getFightFacts(battle),
		target,
	);
	if (attack.weapons.length === 0 || target.groups.length === 0) return null;

	return { attack, target };
}

/** Whether Plunging Fire works, which it doesn't for attacks of Aircraft or against them. */
function canPlunge(...units: BattleUnit[]): boolean {
	return !units.some((unit) => getKeywords(unit).includes("AIRCRAFT"));
}

/** What a unit attacks a target with, without the rules that inflict mortal wounds but don't work in this fight. */
function getAttack(
	unit: BattleUnit,
	type: AttackType,
	situation: Situation,
	{ keywords, effects }: Target,
): Attack {
	// The target's rules can give abilities to the attacks that target it, such as [HAZARDOUS].
	const given = effects.filter((effect) => effect.type === "keyword");
	const weapons = getAttackingWeapons(unit, type, situation).map((weapon) =>
		given.length > 0
			? { ...weapon, effects: [...weapon.effects, ...given] }
			: weapon,
	);
	// Units only use these rules in their own turn, or after a move.
	const isOverwatch =
		type === "ranged" &&
		situation.snapShooting &&
		weapons.some(({ mortalWounds }) => !mortalWounds);
	return {
		weapons: weapons.filter(({ mortalWounds }) => {
			if (!mortalWounds) return true;
			const { when } = mortalWounds;
			return (
				!isOverwatch &&
				(!when?.target || matchesKeywords(when.target, keywords)) &&
				(!when?.situation || situation[when.situation])
			);
		}),
		situation,
	};
}

/** Returns the preferred type of attack if the unit has weapons for it, or else what it's better at. */
export function getAttackType(
	unit: BattleUnit,
	preferred?: AttackType,
): AttackType {
	if (preferred && getAttackingWeapons(unit, preferred).length > 0) {
		return preferred;
	}

	const getDamage = (type: AttackType) =>
		simulate(
			{
				attack: getAttack(unit, type, NO_SITUATION, TYPICAL_TARGET),
				target: TYPICAL_TARGET,
			},
			500,
		).damage.mean;
	return getDamage("melee") > getDamage("ranged") * MELEE_ADVANTAGE
		? "melee"
		: "ranged";
}

/**
 * Returns the weapons of a unit that attack, with everything that modifies them, between the rules that inflict mortal
 * wounds before and after. A weapon that some of its models use with wargear that changes their attacks, such as a
 * weapon support system, attacks in shares: one for the models with the wargear, and one for the rest. The shares have
 * the id of the weapon. While the unit or its target is engaged, only the weapons that can shoot then are there, with a
 * profile that can.
 */
export function getAttackingWeapons(
	unit: BattleUnit,
	type: AttackType,
	situation: Situation = NO_SITUATION,
): AttackingWeapon[] {
	const armed = armUnit(unit, type, situation);
	const rules = getAttackRules(armed);
	const weapons = sortByPart(armed.parts, armed.weapons).flatMap((weapon) => {
		if (weapon.type !== type || getWeaponCount(armed, weapon) === 0) return [];
		const [profile] = getUsableProfiles(armed, weapon, situation, rules);
		return profile === undefined
			? []
			: getAttacks(armed, weapon, profile, situation, rules);
	});
	const { before, after } = getMortalWounds(
		armed,
		rules.abilities,
		type,
		weapons,
	);
	return [...before, ...weapons, ...after];
}

/** A unit with the weapons that it uses in a fight, which are others while it shoots at what it's engaged with. */
export function armUnit(
	unit: BattleUnit,
	type: AttackType,
	situation: Situation,
): BattleUnit {
	return type === "ranged" && isCloseFight(situation)
		? drawSidearms(unit)
		: unit;
}

/**
 * Returns the profiles of a weapon that its unit can attack with, by their index, with the one that the player chose
 * first. There's none if the weapon can't shoot while the unit or its target is engaged.
 */
export function getUsableProfiles(
	unit: BattleUnit,
	weapon: BattleWeapon,
	situation: Situation,
	rules = getAttackRules(unit),
): number[] {
	const others = [...weapon.profiles.keys()].filter(
		(index) => index !== weapon.profile,
	);
	return [weapon.profile, ...others].filter(
		(profile) => getAttacks(unit, weapon, profile, situation, rules).length > 0,
	);
}

/** What changes the attacks of a unit: its abilities, and what single models have, by the id of their profile. */
interface AttackRules {
	abilities: BattleAbility[];
	bearers: Map<string, Carried[][]>;
}

function getAttackRules(unit: BattleUnit): AttackRules {
	const abilities = getActiveAbilities(unit, "attack");
	return {
		abilities,
		bearers: addBearers(getBearers(unit, "attack"), abilities),
	};
}

/** The shares that a weapon attacks in with a profile, or would if the unit had one, as far as they can shoot. */
function getAttacks(
	unit: BattleUnit,
	own: BattleWeapon,
	index: number,
	situation: Situation,
	{ abilities, bearers }: AttackRules,
): AttackingWeapon[] {
	const { id, type } = own;
	const profile = own.profiles[index];
	if (!profile) return [];

	const count = Math.max(1, getWeaponCount(unit, own));
	const weapon = { ...own, profile: index };
	const effects = [...weapon.effects, ...getWeaponEffects(abilities, weapon)];
	const owner = getOwner(unit, weapon);
	return getWeaponShares(unit, weapon, count, bearers)
		.map(
			(share): AttackingWeapon => ({
				id,
				type,
				count: share.count,
				profile,
				effects: [...effects, ...getCarriedEffects(share.carried, weapon)],
			}),
		)
		.filter(
			(attack) =>
				type === "melee" ||
				canShoot(attack, owner !== undefined && isBig(owner), situation),
		);
}

/** What a single model has that changes its attacks: its wargear, or an ability that the player selected it for. */
type Carried = Pick<BattleWargear, "id" | "abilities">;

/** Gives the abilities for a single model to the first one with its profile, next to the wargear that models have. */
function addBearers(
	wargear: Map<string, BattleWargear[][]>,
	abilities: BattleAbility[],
): Map<string, Carried[][]> {
	const bearers = new Map<string, Carried[][]>(wargear);
	for (const ability of abilities) {
		if (!ability.model) continue;
		const [first = [], ...others] = bearers.get(ability.model) ?? [];
		bearers.set(ability.model, [
			[...first, { id: ability.id, abilities: [ability] }],
			...others,
		]);
	}
	return bearers;
}

/** Some of a weapon, used by models that carry the same wargear for it. */
interface WeaponShare {
	count: number;
	carried: Carried[];
}

/**
 * Splits a weapon between the models that carry wargear for it and those that don't, in proportion to how many
 * of it each model has by default. Weapons that the models don't have by default go to those that can take
 * them, evenly. What can't be split evenly goes to the models with wargear first.
 */
function getWeaponShares(
	unit: BattleUnit,
	weapon: BattleWeapon,
	count: number,
	bearers: Map<string, Carried[][]>,
): WeaponShare[] {
	const weights = getWeaponWeights(unit, weapon);
	const shares = new Map<string, { carried: Carried[]; weight: number }>();
	for (const model of unit.models) {
		const weight = weights.get(model.id) ?? 0;
		if (weight === 0) continue;
		const pieces = bearers.get(model.id) ?? [];
		for (let index = 0; index < model.count; index++) {
			const carried = (pieces[index] ?? []).filter((wargear) =>
				changesWeapon(wargear, weapon),
			);
			const key = carried.map(({ id }) => id).join("+");
			const share = shares.get(key) ?? { carried, weight: 0 };
			shares.set(key, { carried, weight: share.weight + weight });
		}
	}

	const total = [...shares.values()].reduce(
		(sum, { weight }) => sum + weight,
		0,
	);
	const [only] = shares.values();
	if (total === 0) return [{ count, carried: [] }];
	if (shares.size === 1 && only) return [{ count, carried: only.carried }];

	// The largest remainder method, which keeps the total.
	const exact = [...shares.values()].map(({ carried, weight }) => ({
		carried,
		value: (count * weight) / total,
	}));
	const result = exact.map(({ carried, value }) => ({
		carried,
		count: Math.floor(value + TIE),
	}));
	const remainder = ({ value }: { value: number }) =>
		value - Math.floor(value + TIE);
	const order = exact
		.map((share, index) => ({ share, index }))
		.sort(
			(a, b) =>
				(Math.abs(remainder(b.share) - remainder(a.share)) > TIE
					? remainder(b.share) - remainder(a.share)
					: 0) || b.share.carried.length - a.share.carried.length,
		);
	let left = count - result.reduce((sum, share) => sum + share.count, 0);
	for (const { index } of order) {
		const share = result[index];
		if (left <= 0 || !share) break;
		share.count++;
		left--;
	}
	return result.filter((share) => share.count > 0);
}

/**
 * Returns how much of a weapon each model of its part has, by the id of its profile: how many it uses by
 * default, or else carries, or else 1 if it can take the weapon.
 */
function getWeaponWeights(
	unit: BattleUnit,
	{ partId, usedBy, carriedBy, limit }: BattleWeapon,
): Map<string, number> {
	const models = unit.models.filter((model) => model.partId === partId);
	const has = (counts: Record<string, number> | undefined) =>
		counts !== undefined &&
		models.some((model) => model.count * (counts[model.id] ?? 0) > 0);
	const counts = has(usedBy) ? usedBy : has(carriedBy) ? carriedBy : undefined;
	if (counts) {
		return new Map(models.map((model) => [model.id, counts[model.id] ?? 0]));
	}

	// Some weapons can only be taken by one kind of model, such as the leader of the unit.
	const offered = limit?.offered ?? [];
	const takers = offered.every(({ model }) => model !== undefined)
		? offered.map(({ model = 0 }) => getModelId(partId, model))
		: [];
	return new Map(
		models.map((model) => [
			model.id,
			takers.length === 0 || takers.includes(model.id) ? 1 : 0,
		]),
	);
}

/** Wargear that changes the attacks of its bearer with this weapon, such as a weapon support system. */
function changesWeapon(wargear: Carried, weapon: BattleWeapon): boolean {
	return getCarriedEffects([wargear], weapon).length > 0;
}

/** What the wargear of the models that use a weapon does for its attacks. */
function getCarriedEffects(carried: Carried[], weapon: BattleWeapon): Effect[] {
	return carried.flatMap(({ abilities }) =>
		abilities
			.filter(
				(ability) =>
					ability.single &&
					ability.side === "attack" &&
					isForWeapon(ability, weapon),
			)
			.flatMap(({ effects }) => effects)
			.filter(({ when }) => !when?.attack || when.attack === weapon.type),
	);
}

/** What the abilities of a unit do for all of a weapon. */
function getWeaponEffects(
	abilities: BattleAbility[],
	weapon: BattleWeapon,
): Effect[] {
	return abilities
		.filter(
			(ability) =>
				!ability.model &&
				(!ability.single || ability.partId === weapon.partId) &&
				isForWeapon(ability, weapon),
		)
		.flatMap(({ effects }) => effects)
		.filter(({ type }) => type !== "mortalWounds");
}

/** Whether an ability changes the attacks of a weapon, with the profile that it uses. */
function isForWeapon(
	{ weapon: names }: Pick<Ability, "weapon">,
	{ name, profiles, profile }: BattleWeapon,
): boolean {
	return !names || isNamed(names, name, profiles[profile]?.name);
}

export function getTarget(unit: BattleUnit): Target {
	const shared = getActiveAbilities(unit, "defence")
		.filter((ability) => isShared(unit, ability))
		.flatMap(({ effects }) => effects);

	return {
		groups: getModelGroups(unit).map(
			({ id, model, count, wounds, effects }): TargetGroup => ({
				id,
				models: count,
				toughness: model.toughness,
				wounds,
				save: model.save,
				character: Boolean(model.character),
				attached: model.partId !== unit.parts[0]?.id,
				effects: [...getSaves(model), ...effects],
			}),
		),
		keywords: getKeywords(unit),
		effects: withoutWounds(shared),
	};
}

/** Models that are alike in a fight: they have the same profile, and the same wargear that changes them. */
export interface ModelGroup {
	/** The id of the profile, followed by those of the wargear if the models have any. */
	id: string;
	/** Such as "Crisis Shas'ui + shield drone". */
	name: string;
	model: BattleModel;
	count: number;
	/** Of each model, with what its wargear and the abilities of its unit add. */
	wounds: number;
	/** What these models have and the rest of the unit doesn't, apart from their wounds. */
	effects: Effect[];
}

/**
 * Returns the models of a unit as they fight, in the order in which they're lost. Models of one profile
 * that carry different wargear, such as shield drones, are told apart. Those that carry more are lost
 * first, because their extra wounds make each of them harder to lose.
 */
export function getModelGroups(unit: BattleUnit): ModelGroup[] {
	const abilities = getActiveAbilities(unit, "defence");
	const shared = abilities
		.filter((ability) => isShared(unit, ability))
		.flatMap(({ effects }) => effects);
	const bearers = getBearers(unit, "defence");

	return unit.models
		.filter(({ count }) => count > 0)
		.flatMap((model) => {
			const own = abilities
				.filter(
					(ability) => !isShared(unit, ability) && isForModel(ability, model),
				)
				.flatMap(({ effects }) => effects);
			const pieces = bearers.get(model.id) ?? [];
			// Models with the same wargear are put together, in the order in which they're lost.
			const groups = new Map<
				string,
				{ carried: BattleWargear[]; count: number }
			>();
			for (let index = 0; index < model.count; index++) {
				const carried = pieces[index] ?? [];
				const key = carried.map(({ id }) => id).join("+");
				const group = groups.get(key) ?? { carried, count: 0 };
				groups.set(key, { ...group, count: group.count + 1 });
			}
			return [...groups].map(([key, { carried, count }]) => {
				const effects = [...own, ...getBearerEffects(carried)];
				return {
					id: key ? `${model.id}+${key}` : model.id,
					name: carried.length
						? `${model.name} + ${describePieces(carried)}`
						: model.name,
					model,
					count,
					wounds: Math.max(
						1,
						model.wounds + sumWounds([...shared, ...effects]),
					),
					effects: withoutWounds(effects),
				};
			});
		});
}

/** Abilities of a single model don't affect the rest of a unit that it's attached to. Some are only for characters. */
function isShared(
	unit: BattleUnit,
	{ single, characters }: BattleAbility,
): boolean {
	return !characters && (!single || unit.parts.length === 1);
}

/** What the wargear of a model does for it, such as the extra wound of each of its shield drones. */
function getBearerEffects(carried: BattleWargear[]): Effect[] {
	return carried.flatMap(({ abilities }) =>
		abilities
			.filter(({ single, side }) => single && side === "defence")
			.flatMap(({ effects }) => effects),
	);
}

/** Names wargear such as "shield drone", or "2 shield drones". */
function describePieces(carried: BattleWargear[]): string {
	const counts = new Map<string, number>();
	for (const { name } of carried) counts.set(name, (counts.get(name) ?? 0) + 1);
	return [...counts]
		.map(([name, count]) =>
			count > 1 ? `${count} ${name.toLowerCase()}s` : name.toLowerCase(),
		)
		.join(" + ");
}

/** Wounds are part of the models before the fight starts, so the simulation doesn't see them. */
function sumWounds(effects: Effect[]): number {
	return effects.reduce(
		(sum, effect) => (effect.type === "wounds" ? sum + effect.value : sum),
		0,
	);
}

function withoutWounds(effects: Effect[]): Effect[] {
	return effects.filter(({ type }) => type !== "wounds");
}

function getKeywords({ parts }: BattleUnit): string[] {
	return [...new Set(parts.flatMap(({ keywords }) => keywords))];
}

function getSaves({
	invulnerable,
	invulnerableAgainst: attack,
	feelNoPain,
}: BattleModel): Effect[] {
	const effects: Effect[] = [];
	if (invulnerable) {
		effects.push({
			type: "invulnerable",
			value: invulnerable,
			...(attack && { when: { attack } }),
		});
	}
	if (feelNoPain) effects.push({ type: "feelNoPain", value: feelNoPain });
	return effects;
}

/** The abilities that work in this fight, those of the wargear included. */
function getActiveAbilities(
	unit: BattleUnit,
	side: BattleAbility["side"],
): BattleAbility[] {
	return [...unit.abilities, ...getWargearAbilities(unit)].filter(
		(ability) =>
			ability.active &&
			ability.side === side &&
			(!ability.leading || ability.partId !== unit.parts[0]?.id),
	);
}

/**
 * Returns the facts about a fight that make a difference to these weapons.
 * @param units Both sides of the fight, the attacker first.
 */
export function getRelevantSituation(
	attacks: AttackingWeapon[],
	situation: Situation,
	units: BattleUnit[],
): (keyof Situation)[] {
	// Nothing changes the dice for mortal wounds, but some rules only roll them after charging.
	const weapons = attacks.filter(({ mortalWounds }) => !mortalWounds);
	const keywords = weapons.flatMap(({ profile, effects }) =>
		[
			...profile.keywords,
			...effects.flatMap((effect) =>
				effect.type === "keyword" ? effect.value : [],
			),
		].flatMap((keyword) => parseKeyword(keyword)?.name ?? []),
	);
	const conditions = attacks.flatMap(({ effects, mortalWounds }) =>
		[...effects, ...(mortalWounds ? [mortalWounds] : [])].flatMap(
			({ when }) => when?.situation ?? [],
		),
	);
	const hasAny = (...names: KeywordName[]) =>
		names.some((name) => keywords.includes(name));

	if (attacks.some(({ type }) => type === "melee")) {
		return hasAny("LANCE") || conditions.includes("charged") ? ["charged"] : [];
	}

	const { attackerEngaged } = situation;
	const isIndirect = hasAny("INDIRECT FIRE") && !attackerEngaged;
	const relevant: [keyof Situation, boolean][] = [
		[
			"halfRange",
			hasAny("RAPID FIRE", "MELTA", "CONVERSION") ||
				conditions.includes("halfRange"),
		],
		["steady", hasAny("HEAVY") && !attackerEngaged],
		[
			"stationary",
			conditions.includes("stationary") || (isIndirect && situation.indirect),
		],
		["indirect", isIndirect],
		["spotted", isIndirect && situation.indirect && situation.stationary],
		["attackerEngaged", weapons.length > 0 || attackerEngaged],
		[
			"engagedElsewhere",
			attackerEngaged && Boolean(units[0]?.parts.some(isBig)),
		],
		["plungingFire", weapons.length > 0 && canPlunge(...units)],
		["snapShooting", weapons.length > 0 && !attackerEngaged],
	];
	return relevant.flatMap(([name, isRelevant]) => (isRelevant ? name : []));
}

/** The wounds that a unit loses on average by using its own Hazardous weapons. */
export function getHazardDamage(
	unit: BattleUnit,
	weapons: AttackingWeapon[],
): number {
	const failed = weapons
		.filter((weapon) => hasAbility(weapon, "HAZARDOUS"))
		.reduce((sum, weapon) => sum + weapon.count * getHazardChance(weapon), 0);
	const isBig = unit.parts.every(({ keywords }) =>
		keywords.some((keyword) => ["MONSTER", "VEHICLE"].includes(keyword)),
	);
	return failed * (isBig ? 3 : 1);
}

/** The chance that a Hazardous weapon hurts the unit that uses it. */
function getHazardChance(weapon: AttackingWeapon): number {
	const effects = weapon.effects.filter(({ when }) => fitsWeapon(weapon, when));
	const bonus = effects.reduce(
		(sum, effect) => (effect.type === "hazardRoll" ? sum + effect.value : sum),
		0,
	);
	const chance = Math.max(0, HAZARD_ROLL - bonus) / 6;
	return effects.some(({ type }) => type === "rerollHazards")
		? chance ** 2
		: chance;
}

/** Adds what a unit's army does for it, the detachments of the army, and the unit's enhancement. */
export function addRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleUnit {
	return addEnhancement(
		addDetachments(addArmyRules(unit, detachments), detachments),
		detachments,
	);
}
