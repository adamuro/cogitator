import type { Effect } from "@/simulation/effects";
import {
	type KeywordName,
	hasAbility,
	parseKeyword,
} from "@/simulation/keywords";
import { simulate } from "@/simulation/simulate";
import type {
	Attack,
	AttackType,
	AttackingWeapon,
	Fight,
	Situation,
	Target,
	TargetGroup,
} from "@/simulation/types";
import { addStratagem } from "./stratagems";
import type {
	Battle,
	BattleAbility,
	BattleModel,
	BattleUnit,
	BattleWeapon,
} from "./types";
import { getWeaponCount, sortByPart } from "./unit";

/** The chance that a Hazardous weapon hurts the unit that uses it. */
const HAZARD_CHANCE = 2 / 6;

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

export const NO_SITUATION: Situation = {
	halfRange: false,
	stationary: false,
	charged: false,
	cover: false,
	plungingFire: false,
	engaged: false,
	snapShooting: false,
	indirect: false,
	spotted: false,
};

/** Returns what has to be simulated, or null if nothing can happen. */
export function getFight({
	attacker,
	defender,
	attackType,
	situation,
	stratagems,
}: Battle): Fight | null {
	if (!attacker || !defender) return null;

	const weapons = getAttackingWeapons(
		addStratagem(attacker, stratagems.attacker, "attacker", attackType),
		attackType,
	);
	const target = getTarget(
		addStratagem(defender, stratagems.defender, "defender", attackType),
	);
	return weapons.length > 0 && target.groups.length > 0
		? { attack: { weapons, situation }, target }
		: null;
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
				attack: {
					weapons: getAttackingWeapons(unit, type),
					situation: NO_SITUATION,
				},
				target: TYPICAL_TARGET,
			},
			500,
		).damage.mean;
	return getDamage("melee") > getDamage("ranged") * MELEE_ADVANTAGE
		? "melee"
		: "ranged";
}

/** Returns the weapons of a unit that attack, with everything that modifies them. */
export function getAttackingWeapons(
	unit: BattleUnit,
	type: AttackType,
): AttackingWeapon[] {
	return sortByPart(unit.parts, unit.weapons).flatMap((weapon) => {
		const profile = weapon.profiles[weapon.profile];
		const count = getWeaponCount(unit, weapon);
		if (!profile || weapon.type !== type || count === 0) return [];

		return {
			id: weapon.id,
			type,
			count,
			profile,
			effects: [...weapon.effects, ...getWeaponEffects(unit, weapon)],
		};
	});
}

function getWeaponEffects(unit: BattleUnit, weapon: BattleWeapon): Effect[] {
	return getActiveAbilities(unit, "attack")
		.filter(
			(ability) =>
				(!ability.single || ability.partId === weapon.partId) &&
				(!ability.weapon || ability.weapon === weapon.name),
		)
		.flatMap(({ effects }) => effects);
}

export function getTarget(unit: BattleUnit): Target {
	const abilities = getActiveAbilities(unit, "defence");
	// Abilities of a single model don't affect the rest of an attached unit.
	const isShared = ({ single }: BattleAbility) =>
		!single || unit.parts.length === 1;

	return {
		groups: unit.models
			.filter(({ count }) => count > 0)
			.map((model) => ({
				...getGroup(unit, model),
				effects: [
					...getSaves(model),
					...abilities
						.filter(
							(ability) =>
								!isShared(ability) && ability.partId === model.partId,
						)
						.flatMap(({ effects }) => effects),
				],
			})),
		keywords: getKeywords(unit),
		effects: abilities.filter(isShared).flatMap(({ effects }) => effects),
	};
}

function getKeywords({ parts }: BattleUnit): string[] {
	return [...new Set(parts.flatMap(({ keywords }) => keywords))];
}

function getGroup(
	{ parts }: BattleUnit,
	model: BattleModel,
): Omit<TargetGroup, "effects"> {
	return {
		id: model.id,
		models: model.count,
		toughness: model.toughness,
		wounds: model.wounds,
		save: model.save,
		character: Boolean(model.character),
		attached: model.partId !== parts[0]?.id,
	};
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

function getActiveAbilities(
	{ parts, abilities }: BattleUnit,
	side: BattleAbility["side"],
): BattleAbility[] {
	return abilities.filter(
		(ability) =>
			ability.active &&
			ability.side === side &&
			(!ability.leading || ability.partId !== parts[0]?.id),
	);
}

/** Returns the facts about a fight that make a difference to these weapons. */
export function getRelevantSituation(
	weapons: AttackingWeapon[],
	situation: Situation,
): (keyof Situation)[] {
	const keywords = weapons.flatMap(({ profile, effects }) =>
		[
			...profile.keywords,
			...effects.flatMap((effect) =>
				effect.type === "keyword" ? effect.value : [],
			),
		].flatMap((keyword) => parseKeyword(keyword)?.name ?? []),
	);
	const conditions = weapons.flatMap(({ effects }) =>
		effects.flatMap(({ when }) => when?.situation ?? []),
	);
	const hasAny = (...names: KeywordName[]) =>
		names.some((name) => keywords.includes(name));

	if (weapons.some(({ type }) => type === "melee")) {
		return hasAny("LANCE") || conditions.includes("charged") ? ["charged"] : [];
	}

	const isIndirect = hasAny("INDIRECT FIRE");
	const relevant: [keyof Situation, boolean][] = [
		[
			"halfRange",
			hasAny("RAPID FIRE", "MELTA", "CONVERSION") ||
				conditions.includes("halfRange"),
		],
		[
			"stationary",
			hasAny("HEAVY") ||
				conditions.includes("stationary") ||
				(isIndirect && situation.indirect),
		],
		["indirect", isIndirect],
		["spotted", isIndirect && situation.indirect && situation.stationary],
		["engaged", weapons.length > 0],
		["plungingFire", weapons.length > 0],
		["snapShooting", weapons.length > 0],
	];
	return relevant.flatMap(([name, isRelevant]) => (isRelevant ? name : []));
}

/** The wounds that a unit loses on average by using its own Hazardous weapons. */
export function getHazardDamage(
	unit: BattleUnit,
	weapons: AttackingWeapon[],
): number {
	const count = weapons
		.filter((weapon) => hasAbility(weapon, "HAZARDOUS"))
		.reduce((sum, weapon) => sum + weapon.count, 0);
	const isBig = unit.parts.every(({ keywords }) =>
		keywords.some((keyword) => ["MONSTER", "VEHICLE"].includes(keyword)),
	);
	return count * HAZARD_CHANCE * (isBig ? 3 : 1);
}
