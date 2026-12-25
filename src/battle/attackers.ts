import type { Attacker } from "@/simulation/sequence";
import type {
	AttackingWeapon,
	AttackType,
	Fight,
	Situation,
} from "@/simulation/types";
import { copySwitched } from "./army-rules";
import { ATTACK_TYPES } from "./describe";
import { isBig, isCloseFight } from "./engagement";
import { getBackfires } from "./mortal-wounds";
import { getPoints } from "./points";
import { getSide, organise, replaceSide } from "./sides";
import {
	getAttackType,
	getFight,
	getFightFacts,
	getHazardDamage,
	NO_SITUATION,
} from "./simulation";
import { getImplied, isUsed } from "./stratagems";
import type { Battle, BattleDetachment, BattleUnit } from "./types";
import { getUnitName } from "./unit";

/** The most units that can attack the same target, which is how many the charts have colours for. */
export const MAX_ATTACKERS = 8;

/** The attacks of several units on the same target, with the place of the one that changed. */
export interface ChangedAttacks {
	attacks: Battle[];
	index: number;
}

/**
 * The fight of each unit that attacks, in their order, as if it were the only one. That's the fight itself if there's
 * just one attacker.
 */
export function getAttacks(battle: Battle): Battle[] {
	const { others, ...first } = battle;
	if (!others) return [battle];
	return [
		first,
		...others.map((other) => replaceSide(first, other, "attacker")),
	];
}

/** Puts the attackers of other fights in the place of those of a fight, in their order. */
export function setAttacks(battle: Battle, attacks: Battle[]): Battle {
	const [first, ...others] = attacks.map((attack) =>
		getSide(attack, "attacker"),
	);
	if (!first) return battle;
	const joined = replaceSide(battle, first, "attacker");
	return others.length > 0 ? { ...joined, others } : joined;
}

/**
 * The attack of a new unit, next to one that's there already. It's in the same army, whose detachments it has then, and
 * which has the same rules switched on, such as Oath of Moment for the target.
 */
export function createAttack(unit: BattleUnit, beside: Battle): Battle {
	const { situation, stratagems, detachments } = beside;
	return {
		...beside,
		attacker: copySwitched(unit, beside.attacker, detachments.attacker),
		attackType: getAttackType(unit),
		situation: {
			...NO_SITUATION,
			cover: situation.cover,
			targetEngaged: situation.targetEngaged,
		},
		stratagems: { ...stratagems, attacker: null },
	};
}

/** The same attack once more, without its stratagem, which can't be used twice in a phase. */
export function copyAttack(attack: Battle): Battle {
	return { ...attack, stratagems: { ...attack.stratagems, attacker: null } };
}

/** The units that can attack once more, with their names. Those that are set up the same are there just once. */
export function listCopyable(
	attacks: Battle[],
): { name: string; attack: Battle }[] {
	const units = attacks.map(({ attacker }) => JSON.stringify(attacker));
	const different = attacks.filter(
		(_, index) => units.indexOf(units[index] ?? "") === index,
	);
	const names = getAttackerNames(different);
	return different.map((attack, index) => ({
		name: names[index] ?? "",
		attack,
	}));
}

/**
 * Adds an attack after the others, or before the first one in which a unit fights if this one shoots. It does without
 * its stratagem if another unit uses the same one.
 */
export function addAttack(attacks: Battle[], added: Battle): ChangedAttacks {
	const attack = fitStratagem(attacks, added);
	return settleOrder([...attacks, attack], attacks.length);
}

/**
 * Puts the attack of another unit, such as a saved one, in the place of one, or where it can happen. It does without its
 * stratagem if one of the other units uses the same one.
 */
export function replaceAttack(
	attacks: Battle[],
	index: number,
	attack: Battle,
): ChangedAttacks {
	const others = attacks.filter((_, place) => place !== index);
	return changeAttack(attacks, index, fitStratagem(others, attack));
}

/** An attack next to others, without its stratagem if one of them uses the same one in that phase. */
function fitStratagem(others: Battle[], attack: Battle): Battle {
	const { attacker: used } = attack.stratagems;
	const taken = getTakenStratagems([...others, attack], others.length);
	return used && taken.has(used.id) ? copyAttack(attack) : attack;
}

/** Puts an attack in the place of another one, or where it can happen if its type has changed. */
export function changeAttack(
	attacks: Battle[],
	index: number,
	changed: Battle,
): ChangedAttacks {
	const isSameType = attacks[index]?.attackType === changed.attackType;
	const next = attacks.map((attack, place) =>
		place === index ? changed : attack,
	);
	return isSameType ? { attacks: next, index } : settleOrder(next, index);
}

/** Moves an attack as little as it takes to keep the order of a turn, in which units shoot before any of them fight. */
function settleOrder(attacks: Battle[], index: number): ChangedAttacks {
	const attack = attacks[index];
	if (!attack) return { attacks, index };

	const others = attacks.filter((_, place) => place !== index);
	const types = others.map(({ attackType }) => attackType);
	const firstFight = types.indexOf("melee");
	const place =
		attack.attackType === "melee"
			? Math.max(index, types.lastIndexOf("ranged") + 1)
			: firstFight === -1
				? index
				: Math.min(index, firstFight);
	return {
		attacks: [...others.slice(0, place), attack, ...others.slice(place)],
		index: place,
	};
}

/**
 * Organises the army of one of the attackers in other detachments. The others that had the same ones are in the same
 * army, so they have the new ones too. What the player switched for each unit stays as it is.
 */
export function organiseAttackers(
	attacks: Battle[],
	index: number,
	chosen: BattleDetachment[],
): Battle[] {
	const before = attacks[index]?.detachments.attacker ?? [];
	return attacks.map((attack, place) => {
		if (place === index) return organise(attack, "attacker", chosen);

		const own = attack.detachments.attacker;
		if (!areSame(own, before) || areSame(before, chosen)) return attack;
		return organise(
			attack,
			"attacker",
			chosen.map(
				(detachment) =>
					own.find(({ id }) => id === detachment.id) ?? detachment,
			),
		);
	});
}

function areSame(some: { id: string }[], others: { id: string }[]): boolean {
	return (
		some.length === others.length &&
		some.every(({ id }, index) => id === others[index]?.id)
	);
}

/**
 * The stratagems that other attackers use in the same phase, in which each can only be used once, with the name of the
 * unit that uses it, by their ids.
 */
export function getTakenStratagems(
	attacks: Battle[],
	index: number,
): ReadonlyMap<string, string> {
	const type = attacks[index]?.attackType;
	const names = getAttackerNames(attacks);
	return new Map(
		attacks.flatMap(({ attackType, stratagems }, place) => {
			const isTaken =
				place !== index &&
				attackType === type &&
				isUsed(stratagems.attacker, "attacker", attackType);
			return isTaken && stratagems.attacker
				? [[stratagems.attacker.id, names[place] ?? ""]]
				: [];
		}),
	);
}

/**
 * Tells the attackers apart, whatever their order is, by their units and characters and by how they attack. Those that
 * are alike get a number.
 */
export function getAttackerKeys(attacks: Battle[]): string[] {
	const kinds = attacks.map(({ attacker, attackType }) =>
		[attackType, ...(attacker?.parts ?? []).map(({ id }) => id)].join(" "),
	);
	return kinds.map((kind, index) => {
		const before = kinds.slice(0, index).filter((other) => other === kind);
		return `${kind} ${before.length}`;
	});
}

/**
 * The names of the attackers, told apart where several have the same: by how they attack, as for a unit that shoots and
 * then fights, or with numbers.
 * @param withTypes Set to false where the names are next to how the units attack.
 */
export function getAttackerNames(
	attacks: Battle[],
	withTypes = true,
): string[] {
	const names = attacks.map(getAttackerName);
	return attacks.map(({ attackType }, index) => {
		const name = names[index] ?? "";
		const same = attacks.filter((_, other) => names[other] === name);
		if (same.length === 1) return name;

		const types = new Set(same.map((attack) => attack.attackType));
		if (types.size === same.length) {
			return withTypes
				? `${name}, ${ATTACK_TYPES[attackType].toLowerCase()}`
				: name;
		}
		const before = names.slice(0, index).filter((other) => other === name);
		return `${name} ${before.length + 1}`;
	});
}

function getAttackerName({ attacker }: Battle): string {
	return attacker ? getUnitName(attacker) : "";
}

/** Says how a unit attacks and what it costs, such as "Shooting · 80 points". */
export function describeAttacker({ attacker, attackType }: Battle): string {
	const points = attacker && getPoints(attacker);
	const type = ATTACK_TYPES[attackType];
	return points === null ? type : `${type} · ${points} points`;
}

/** Units of the same name, of which there are as many as shoot or as fight: one that does both is the same unit. */
interface AttackingUnits {
	name: string;
	count: number;
	/** What all of them cost, or null if that isn't known. */
	points: number | null;
}

function groupAttackers(attacks: Battle[]): AttackingUnits[] {
	const names = new Set(attacks.map(getAttackerName).filter(Boolean));
	return [...names].map((name) => {
		const same = attacks.filter((attack) => getAttackerName(attack) === name);
		const byType = (["ranged", "melee"] as const).map((type) =>
			same.filter(({ attackType }) => attackType === type),
		);
		const points = byType.map((units) =>
			units.reduce<number | null>((sum, { attacker }) => {
				const own = attacker && getPoints(attacker);
				return sum === null || own === null ? null : sum + own;
			}, 0),
		);
		return {
			name,
			count: Math.max(...byType.map(({ length }) => length)),
			points: points.reduce((most, own) =>
				most === null || own === null ? null : Math.max(most, own),
			),
		};
	});
}

/** Names every attacker, such as "2× Intercessor Squad, Aggressor Squad". */
export function nameAttackers(attacks: Battle[]): string {
	return groupAttackers(attacks)
		.map(({ name, count }) => (count > 1 ? `${count}× ${name}` : name))
		.join(", ");
}

/** What all attackers cost together, or null if that isn't known. A unit that shoots and then fights counts once. */
export function getAttackersPoints(attacks: Battle[]): number | null {
	return groupAttackers(attacks).reduce<number | null>(
		(sum, { points }) =>
			sum === null || points === null ? null : sum + points,
		0,
	);
}

/** How the units attack, if all of them attack in the same way. */
export function getSharedType(attacks: Battle[]): AttackType | undefined {
	const [type, ...others] = new Set(
		attacks.map(({ attackType }) => attackType),
	);
	return others.length === 0 ? type : undefined;
}

/** Says how the units attack, such as "Shooting" or "Shooting and fighting". */
export function describeTypes(attacks: Battle[]): string {
	const type = getSharedType(attacks);
	return type
		? ATTACK_TYPES[type]
		: `${ATTACK_TYPES.ranged} and ${ATTACK_TYPES.melee.toLowerCase()}`;
}

/**
 * What has to be simulated for each attacker, or null for one that can't attack. What the defender can only use against
 * one of them, such as Armour of Contempt, is told apart.
 */
export function getAttackers(attacks: Battle[]): (Attacker | null)[] {
	return attacks.map((attack) => {
		const fight = getFight(attack);
		if (!fight) return null;
		if (!usesAgainstOne(attack)) return { fight };

		const unguarded = getFight({
			...attack,
			stratagems: { ...attack.stratagems, defender: null },
		});
		return unguarded ? { fight, unguarded } : { fight };
	});
}

/** Whether the defender uses a stratagem in this attack that only works against one of the attackers. */
function usesAgainstOne({ attackType, stratagems }: Battle): boolean {
	const { defender: used } = stratagems;
	return Boolean(used?.againstOne) && isUsed(used, "defender", attackType);
}

/**
 * The name of the stratagem that the defender uses against some of the attackers, by their places, if it could have
 * used it against others instead.
 * @param fights What was simulated for each of them, or null for one that can't attack.
 * @param guarded The places of those that it uses it against.
 */
export function getGuards(
	attacks: Battle[],
	fights: (Fight | null)[],
	guarded: number[],
): ReadonlyMap<number, string> {
	const couldBe = attacks.filter(
		(attack, place) => fights[place] && usesAgainstOne(attack),
	).length;
	return new Map(
		guarded.flatMap((place): [number, string][] => {
			const used = attacks[place]?.stratagems.defender;
			return used && couldBe > guarded.length ? [[place, used.name]] : [];
		}),
	);
}

/** One of the units that attack, with its weapons and the chance that there's still a target left for it. */
interface ReadyUnit {
	unit: BattleUnit;
	weapons: AttackingWeapon[];
	chance: number;
}

/** The wounds that units lose on average to what they attack with, by its name, such as Hazardous weapons. */
export function getOwnLosses(units: ReadyUnit[]): ReadonlyMap<string, number> {
	const losses = new Map<string, number>();
	for (const { unit, weapons, chance } of units) {
		const own: [name: string, wounds: number][] = [
			["Hazardous", getHazardDamage(unit, weapons)],
			...getBackfires(weapons),
		];
		for (const [name, wounds] of own) {
			if (wounds === 0) continue;
			losses.set(name, (losses.get(name) ?? 0) + wounds * chance);
		}
	}
	return losses;
}

/** What the player can say about a target that units shoot at, and what's true of it. */
export interface TargetSituation {
	options: (keyof Situation)[];
	/** The facts that are true in any of the attacks. */
	facts: Situation;
	/** The facts that something else has settled in all of them. */
	implied: Partial<Situation>;
}

/** Looks at the attacks on a target together. Its situation makes no difference to units that fight it. */
export function getTargetSituation(attacks: Battle[]): TargetSituation {
	const shooting = attacks.filter(({ attackType }) => attackType === "ranged");
	const facts = shooting.map(getFightFacts);
	const implied = shooting.map(({ stratagems }) =>
		getImplied(stratagems.attacker, "ranged"),
	);
	// Others can only be engaged with the attacker, whose panel says so.
	const canBeEngaged =
		shooting[0]?.defender?.parts.some(isBig) &&
		facts.some((own) => !isCloseFight(own));
	const isTrue = (fact: keyof Situation) => facts.some((own) => own[fact]);
	return {
		options:
			shooting.length === 0
				? []
				: ["cover", ...(canBeEngaged ? (["targetEngaged"] as const) : [])],
		facts: {
			...NO_SITUATION,
			cover: isTrue("cover"),
			targetEngaged: isTrue("targetEngaged"),
		},
		implied:
			implied.length > 0 && implied.every((own) => "targetEngaged" in own)
				? { targetEngaged: isTrue("targetEngaged") }
				: {},
	};
}
