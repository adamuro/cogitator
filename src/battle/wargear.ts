import { isForAttack } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import { getModelId, sumAmounts } from "./amounts";
import type {
	BattleAbility,
	BattleModel,
	BattleUnit,
	BattleWargear,
	BattleWeapon,
} from "./types";

/**
 * Returns how many pieces of each wargear the models have, by its id: as many as they have from the start
 * and the player chose, as far as the options allow. If there isn't room for all of them, for example after
 * some models were removed, the wargear further down the list is left out first.
 */
export function getWargearCounts(unit: BattleUnit): Map<string, number> {
	const counts = new Map<string, number>();
	const taken = new Map<string, number>();
	for (const wargear of unit.wargear ?? []) {
		const { each, room } = wargear.limit;
		const takers = getTakers(unit, wargear).length;
		const option = getOptionKey(wargear);
		const others = taken.get(option) ?? 0;
		const count = Math.max(
			0,
			Math.min(
				getChosenWargearCount(unit, wargear),
				each * takers,
				room * takers - others,
			),
		);
		counts.set(wargear.id, count);
		taken.set(option, others + count);
	}
	return counts;
}

/** How many pieces of a wargear the models have from the start, such as every Bullgryn's slabshield. */
export function getStandardCount(
	unit: BattleUnit,
	{ partId, standard }: BattleWargear,
): number {
	return standard ? sumAmounts(unit, partId, standard) : 0;
}

/** How many pieces the player chose, which can be more than the models have room for. */
export function getChosenWargearCount(
	unit: BattleUnit,
	wargear: BattleWargear,
): number {
	return Math.max(0, getStandardCount(unit, wargear) + wargear.extra);
}

export function getWargearCount(
	unit: BattleUnit,
	wargear: BattleWargear,
): number {
	return getWargearCounts(unit).get(wargear.id) ?? 0;
}

/**
 * Returns the most of a wargear that the models can have, next to the others of its option. Models can give up
 * the wargear that it replaces for it, such as a slabshield for a brute shield.
 */
export function getMaxWargearCount(
	unit: BattleUnit,
	wargear: BattleWargear,
): number {
	const { each, room } = wargear.limit;
	const takers = getTakers(unit, wargear).length;
	const counts = getWargearCounts(unit);
	const others = getOption(unit, wargear)
		.filter(({ id, name }) => id !== wargear.id && !replaces(wargear, name))
		.reduce((sum, { id }) => sum + (counts.get(id) ?? 0), 0);
	return Math.max(0, Math.min(each * takers, room * takers - others));
}

/**
 * Changes how many pieces of a wargear the models have, but never to more than they can have. The models give
 * up the wargear that it replaces to make room for it, such as their slabshields for brute shields, and take it
 * back when they give the wargear up. Their weapons stay as they are: setWargearCount() changes those too.
 */
export function changeWargearCount(
	unit: BattleUnit,
	wargear: BattleWargear,
	wanted: number,
): BattleUnit {
	const count = Math.max(
		0,
		Math.min(wanted, getMaxWargearCount(unit, wargear)),
	);
	const counts = getWargearCounts(unit);
	const option = getOption(unit, wargear);
	const replaced = option.filter(({ name }) => replaces(wargear, name));
	const used = option.reduce((sum, { id }) => sum + (counts.get(id) ?? 0), 0);
	const free = wargear.limit.room * getTakers(unit, wargear).length - used;
	const change = count - (counts.get(wargear.id) ?? 0);

	const changed = new Map([[wargear.id, count]]);
	if (change > 0) {
		let missing = change - Math.max(0, free);
		for (const other of replaced) {
			const had = counts.get(other.id) ?? 0;
			const given = Math.min(had, missing);
			if (given <= 0) continue;
			changed.set(other.id, had - given);
			missing -= given;
		}
	} else if (change < 0 && free <= 0) {
		// Models only take back what they gave up for this wargear.
		let returned = Math.min(-change, wargear.extra);
		for (const other of replaced) {
			const taken = Math.min(returned, -other.extra);
			if (taken <= 0) continue;
			changed.set(other.id, (counts.get(other.id) ?? 0) + taken);
			returned -= taken;
		}
	}
	return {
		...unit,
		wargear: (unit.wargear ?? []).map((other) => {
			const set = changed.get(other.id);
			return set === undefined
				? other
				: { ...other, extra: set - getStandardCount(unit, other) };
		}),
	};
}

function replaces({ replaces = [] }: BattleWargear, name: string): boolean {
	return replaces.includes(name);
}

/**
 * Returns the wargear that the player can change on one side of a fight: what makes a difference to this
 * type of attack, and what else the models carry in its place, because it takes room that the wargear could
 * use. Attackers also have what they carry in place of their weapons, such as storm shields instead of storm
 * bolters. The attacker's wargear with weapons, such as gun drones, is among the weapons instead.
 * @param type Missing for a defender that's attacked in both ways.
 */
export function getWargearChoices(
	unit: BattleUnit,
	side: BattleAbility["side"],
	type?: AttackType,
): BattleWargear[] {
	const counts = getWargearCounts(unit);
	const wargear = unit.wargear ?? [];
	const isRelevant = ({ abilities }: BattleWargear) =>
		abilities.some(
			(ability) =>
				ability.side === side &&
				ability.effects.some((effect) => isForAttack(effect, type)),
		);
	const isWeapon = ({ partId, name }: BattleWargear) =>
		side === "attack" &&
		unit.weapons.some(
			(weapon) =>
				weapon.partId === partId &&
				weapon.wargear === name &&
				weapon.type === type,
		);
	const isInPlace = ({ partId, replaces = [] }: BattleWargear) =>
		side === "attack" &&
		unit.weapons.some(
			(weapon) =>
				weapon.partId === partId &&
				weapon.type === type &&
				replaces.includes(weapon.name),
		);
	const options = new Set(
		wargear
			.filter((item) => isRelevant(item) || isWeapon(item))
			.map(getOptionKey),
	);
	return wargear.filter(
		(item) =>
			isRelevant(item) ||
			((counts.get(item.id) ?? 0) > 0 &&
				!isWeapon(item) &&
				(options.has(getOptionKey(item)) || isInPlace(item))),
	);
}

/** Returns the name of a wargear. It says whose wargear it is if another part of the unit has the same. */
export function getWargearName(
	unit: BattleUnit,
	wargear: BattleWargear,
): string {
	const isShared = (unit.wargear ?? []).some(
		(other) => other.name === wargear.name && other.partId !== wargear.partId,
	);
	const owner = unit.parts.find(({ id }) => id === wargear.partId);
	return isShared ? `${wargear.name} (${owner?.name})` : wargear.name;
}

/** The wargear that a weapon comes with, such as the gun drone of its twin pulse carbine. */
export function getWeaponWargear(
	{ wargear = [] }: BattleUnit,
	weapon: BattleWeapon,
): BattleWargear | undefined {
	return weapon.wargear === undefined
		? undefined
		: wargear.find(
				({ partId, name }) =>
					partId === weapon.partId && name === weapon.wargear,
			);
}

/**
 * Returns the abilities that the wargear of a unit gives the whole of it, such as a guardian drone's, and those that
 * its models share, such as a token's, once for each piece. Those that only change their bearer are left to getBearers().
 */
export function getWargearAbilities(unit: BattleUnit): BattleAbility[] {
	const counts = getWargearCounts(unit);
	return (unit.wargear ?? []).flatMap((wargear) => {
		const { id, partId, pooled, abilities } = wargear;
		const count = counts.get(id) ?? 0;
		return Array.from({ length: pooled ? count : Math.min(count, 1) }, () =>
			abilities.filter(({ single }) => pooled || !single),
		)
			.flat()
			.map((ability, index) => ({
				...ability,
				id: `${id}-ability-${index}`,
				partId,
				active: true,
			}));
	});
}

/**
 * Wargear that changes one side of the model that has it, rather than its whole unit: its defence, such as a
 * shield drone, or its attacks, such as a weapon support system.
 */
export function changesBearer(
	{ abilities, pooled }: BattleWargear,
	side: BattleAbility["side"],
): boolean {
	return (
		!pooled &&
		abilities.some(
			(ability) => ability.single === true && ability.side === side,
		)
	);
}

/**
 * Hands out the wargear that changes one side of the models that have it, such as shield drones. The models
 * that are lost first get it first, one piece each before any of them gets a second one. Returns the pieces
 * of each model that has any, by the id of its profile, in the order of its models.
 */
export function getBearers(
	unit: BattleUnit,
	side: BattleAbility["side"],
): Map<string, BattleWargear[][]> {
	const counts = getWargearCounts(unit);
	const bearers = new Map<string, BattleWargear[][]>();
	const options = new Map<string, BattleWargear[]>();
	for (const wargear of unit.wargear ?? []) {
		if (!changesBearer(wargear, side)) continue;
		const option = getOptionKey(wargear);
		options.set(option, [...(options.get(option) ?? []), wargear]);
	}

	for (const option of options.values()) {
		const [first] = option;
		const takers = first ? getTakers(unit, first) : [];
		// The pieces of one option go round the models together, so that none of them has too many.
		let next = 0;
		for (const wargear of option) {
			for (let piece = 0; piece < (counts.get(wargear.id) ?? 0); piece++) {
				const taker = takers[next % takers.length];
				next++;
				if (!taker) break;
				const pieces = bearers.get(taker.model.id) ?? [];
				pieces[taker.index] = [...(pieces[taker.index] ?? []), wargear];
				bearers.set(taker.model.id, pieces);
			}
		}
	}
	return bearers;
}

interface Taker {
	model: BattleModel;
	/** Which of the models with this profile it is. */
	index: number;
}

/**
 * Returns the models that can take the wargear of an option, in the order in which they're lost. Models
 * that the player added can't, because their datasheet doesn't say.
 */
function getTakers(
	unit: BattleUnit,
	{ partId, limit }: BattleWargear,
): Taker[] {
	const { model } = limit.takers;
	const id = model === undefined ? undefined : getModelId(partId, model);
	return unit.models
		.filter(
			(other) =>
				other.partId === partId &&
				!other.custom &&
				(id === undefined || other.id === id),
		)
		.flatMap((other) =>
			Array.from({ length: other.count }, (_, index) => ({
				model: other,
				index,
			})),
		)
		.slice(0, sumAmounts(unit, partId, [limit.takers]));
}

/** The wargear that shares the room of an option with this one, itself included. */
function getOption(unit: BattleUnit, wargear: BattleWargear): BattleWargear[] {
	const option = getOptionKey(wargear);
	return (unit.wargear ?? []).filter((other) => getOptionKey(other) === option);
}

function getOptionKey({ partId, limit }: BattleWargear): string {
	return `${partId}|${limit.option}`;
}
