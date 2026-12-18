import { hasAbility, matchesKeywords } from "@/simulation/keywords";
import type { AttackingWeapon, Situation } from "@/simulation/types";
import type { BattlePart, BattleUnit, BattleWeapon } from "./types";
import {
	changeWeaponCount,
	getFreeSlots,
	getInterchangeable,
	getWeaponCount,
} from "./unit";

/** Whether models are Monsters or Vehicles, which can shoot and be shot at while they're engaged. */
export function isBig({ keywords }: Pick<BattlePart, "keywords">): boolean {
	return matchesKeywords("MONSTER/VEHICLE", keywords);
}

/** Whether the attacker shoots at what it's engaged with. */
export function isCloseFight({
	attackerEngaged,
	engagedElsewhere,
}: Situation): boolean {
	return attackerEngaged && !engagedElsewhere;
}

/**
 * Leaves out what can't be true of two units while either of them is engaged, and adds what follows from it: a unit is
 * within half range of what it's engaged with.
 */
export function settleEngagement(
	situation: Situation,
	attacker: BattleUnit,
	defender: BattleUnit,
): Situation {
	const { attackerEngaged } = situation;
	const engagedElsewhere =
		attackerEngaged && situation.engagedElsewhere && attacker.parts.some(isBig);
	const isClose = attackerEngaged && !engagedElsewhere;
	return {
		...situation,
		engagedElsewhere,
		targetEngaged:
			situation.targetEngaged && !isClose && defender.parts.some(isBig),
		halfRange: situation.halfRange || isClose,
		snapShooting: situation.snapShooting && !attackerEngaged,
		indirect: situation.indirect && !attackerEngaged,
	};
}

/**
 * Whether models can shoot at the target with a weapon, as far as that depends on who is engaged with whom.
 * @param isBigModel Whether they're Monsters or Vehicles.
 */
export function canShoot(
	weapon: AttackingWeapon,
	isBigModel: boolean,
	situation: Situation,
): boolean {
	const isClose = isCloseFight(situation);
	if (situation.attackerEngaged && !isBigModel) {
		return isClose && hasAbility(weapon, "CLOSE-QUARTERS");
	}
	if (!hasAbility(weapon, "BLAST")) return true;
	return (
		!situation.targetEngaged &&
		(!isClose || weapon.effects.some(({ type }) => type === "engagedBlast"))
	);
}

/** The part of a unit that has a weapon. Those whose part is gone belong to the first one. */
export function getOwner(
	{ parts }: BattleUnit,
	{ partId }: BattleWeapon,
): BattlePart | undefined {
	return parts.find(({ id }) => id === partId) ?? parts[0];
}

/**
 * Whether models carry more of a weapon than they shoot with, because they have better ones, such as a pistol next to a
 * rifle.
 */
function isSidearm(unit: BattleUnit, weapon: BattleWeapon): boolean {
	const owner = getOwner(unit, weapon);
	return (
		weapon.type === "ranged" &&
		weapon.carriedBy !== undefined &&
		owner !== undefined &&
		!isBig(owner)
	);
}

/** The sidearms of a unit, each with the weapons that can take its place, such as other pistols. */
export function getSidearms(unit: BattleUnit): BattleWeapon[][] {
	const groups: BattleWeapon[][] = [];
	for (const weapon of unit.weapons) {
		const isKnown = groups.some((group) => group.includes(weapon));
		if (!isKnown && isSidearm(unit, weapon)) {
			groups.push(getInterchangeable(unit, weapon));
		}
	}
	return groups;
}

/**
 * Gives models their sidearms in hand, which they shoot with while they're engaged. How many of each they have then is
 * up to the player, but starts with what they carry and the other pistols that the player has chosen.
 */
export function drawSidearms(unit: BattleUnit): BattleUnit {
	const groups = getSidearms(unit);
	if (groups.length === 0) return unit;

	const sidearms = groups.flat();
	const isChosen = sidearms.some(
		({ engagedExtra }) => engagedExtra !== undefined,
	);
	let drawn: BattleUnit = {
		...unit,
		weapons: unit.weapons.map((weapon) => {
			if (!sidearms.includes(weapon)) return weapon;
			const { carriedBy, engagedExtra = 0, ...rest } = weapon;
			return {
				...rest,
				usedBy: carriedBy ?? weapon.usedBy,
				extra: isChosen ? engagedExtra : Math.min(0, weapon.extra),
			};
		}),
	};
	for (const weapon of isChosen ? [] : sidearms) {
		const own = find(drawn, weapon);
		const count = getWeaponCount(unit, weapon);
		if (weapon.extra <= 0 || count <= getWeaponCount(drawn, own)) continue;
		// Only these make room for each other, because the other weapons have done so already.
		const { weapons } = changeWeaponCount(drawn, own, count);
		drawn = setExtras(
			drawn,
			new Map(
				weapons
					.filter(({ id }) => sidearms.some((sidearm) => sidearm.id === id))
					.map(({ id, extra }) => [id, extra]),
			),
		);
	}
	return groups.reduce(giveUpSidearms, drawn);
}

/** Leaves out the sidearms that models gave up for something else, such as a chainsword. */
function giveUpSidearms(unit: BattleUnit, sidearms: BattleWeapon[]) {
	const group = sidearms.map((weapon) => find(unit, weapon));
	let excess = -getFreeSlots(unit, group);
	if (excess <= 0) return unit;

	const extras = new Map<string, number>();
	for (const weapon of group) {
		const given = Math.min(excess, getWeaponCount(unit, weapon));
		extras.set(weapon.id, weapon.extra - given);
		excess -= given;
	}
	return setExtras(unit, extras);
}

function find({ weapons }: BattleUnit, { id }: BattleWeapon): BattleWeapon {
	const weapon = weapons.find((other) => other.id === id);
	if (!weapon) throw new Error(`The unit has no weapon ${id}.`);
	return weapon;
}

function setExtras(
	unit: BattleUnit,
	extras: ReadonlyMap<string, number>,
): BattleUnit {
	return {
		...unit,
		weapons: unit.weapons.map((weapon) => ({
			...weapon,
			extra: extras.get(weapon.id) ?? weapon.extra,
		})),
	};
}

/**
 * Keeps what the player changed about a unit while its sidearms were drawn. How many of those it has then is kept apart
 * from how many it uses otherwise.
 * @param drawn The unit before the change.
 */
export function holsterSidearms(
	unit: BattleUnit,
	drawn: BattleUnit,
	changed: BattleUnit,
): BattleUnit {
	const sidearms = new Map(
		getSidearms(unit)
			.flat()
			.map((weapon) => [weapon.id, weapon]),
	);
	const isSame = drawn.weapons.every(
		({ id, extra }) =>
			!sidearms.has(id) ||
			changed.weapons.find((weapon) => weapon.id === id)?.extra === extra,
	);
	return {
		...changed,
		weapons: changed.weapons.map((weapon) => {
			const sidearm = sidearms.get(weapon.id);
			if (!sidearm) return weapon;
			const { usedBy, extra, ...changes } = weapon;
			return {
				...sidearm,
				...changes,
				...(!isSame && { engagedExtra: extra }),
			};
		}),
	};
}
