import { getArmies } from "@/catalogue/search";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { type KeywordName, parseKeyword } from "@/simulation/keywords";
import { getActivationsNeeded } from "@/simulation/repeats";
import { simulate } from "@/simulation/simulate";
import type { AttackType, Fight, SimulationResult } from "@/simulation/types";
import { getModelId, sumAmounts } from "./amounts";
import { copySwitched } from "./army-rules";
import { getArmy, keepSwitchedOf } from "./detachments";
import { getOwner, getSidearms, isBig } from "./engagement";
import { getPoints } from "./points";
import { fitBattle } from "./refresh";
import type { SavedFight } from "./saved";
import { rebuildFight } from "./share";
import { replaceSide } from "./sides";
import { getFight } from "./simulation";
import { isUsed } from "./stratagems";
import type {
	Battle,
	BattleDetachment,
	BattleModel,
	BattleUnit,
	BattleWeapon,
} from "./types";
import {
	combineUnits,
	createUnit,
	getInterchangeable,
	getMaxWeaponCount,
	getWeaponCount,
	setWargearCount,
	setWeaponCount,
} from "./unit";
import { getMaxWargearCount, getWargearCount } from "./wargear";

/** Loadouts are played out this often to try them, and this often to tell close ones apart. */
const QUICK_RUNS = 500;
const CAREFUL_RUNS = 2_000;
/** How often a unit is played out with each character, to find the best one. */
const PAIR_RUNS = 1_000;
/**
 * By how many standard errors a loadout has to do more damage to count as better: to be sure of it at a glance, and
 * to find it likely after a closer look.
 */
const SURE = 3;
const LIKELY = 1;
/** How many of the most promising loadouts get a closer look. */
const CLOSE_LOOKS = 3;
/** Only something going wrong takes more changes than this. */
const MAX_CHANGES = 50;

/** What a unit attacks with: a weapon, or a rule that inflicts mortal wounds, which has no count. */
export interface RankedWeapon {
	name: string;
	count?: number;
	/** The wounds that the target loses to all of them on average. */
	damage: number;
}

/** How well a unit attacks the target, with the weapons that do the most damage to it. */
export interface Ranking {
	/** The unit with those weapons. */
	unit: BattleUnit;
	/** Its weapons, and the stratagem of a saved attacker. */
	weapons: RankedWeapon[];
	/** Null if its price isn't known. */
	points: number | null;
	/**
	 * The points that it takes to destroy the target on average, by attacking it with units like this one: infinite if
	 * the unit can't hurt it, and null if its price isn't known.
	 */
	needed: number | null;
	/** The chance that the unit destroys the target with one attack. */
	destroyed: number;
	/** The wounds that the target loses on average. */
	damage: number;
	/** The id of the saved attacker that it is, if it's one. */
	saved?: string;
}

/** A unit of an army to rank, with the characters that can join it. */
export interface Candidate {
	unit: Unit;
	characters: Unit[];
}

/** A unit of a list to rank, as the list has it, with the characters of the list that can join it. */
export interface ListCandidate {
	unit: BattleUnit;
	characters: BattleUnit[];
}

/** A saved attacker to rank, with its attack on the target. */
export interface SavedAttack {
	saved: SavedFight;
	attack: Battle;
}

/**
 * Returns the units of an army that can be ranked. Characters that lead or support units are only ranked together with
 * those.
 */
export function getCandidates(units: Unit[], army: string): Candidate[] {
	const own = getOwnUnits(units, army);
	const characters = own.filter(canJoin);
	return own
		.filter((unit) => !canJoin(unit))
		.map((unit) => ({
			unit,
			characters: characters.filter(({ leads }) => leads.includes(unit.id)),
		}));
}

/**
 * The units of the army's own faction and, for a chapter such as the Black Templars, those of the faction that it
 * belongs to, but no allies.
 */
function getOwnUnits(units: Unit[], army: string): Unit[] {
	const factions = getFactions(units, army);
	return units.filter(
		({ armies, faction }) =>
			armies.includes(army) &&
			(factions.length === 0 || factions.includes(faction)),
	);
}

/** Whether a unit is a character that leads or supports other units. */
function canJoin({ leads }: Unit): boolean {
	return leads.length > 0;
}

/**
 * The factions whose units and detachments an army has: its own and, for a chapter, the one that it belongs to, since
 * every unit of a chapter is a Space Marine too. Empty if no unit is of the army itself.
 */
function getFactions(units: Unit[], army: string): string[] {
	const own = units.filter(({ faction }) => faction === army);
	if (own.length === 0) return [];
	return [...new Set(units.map(({ faction }) => faction))].filter((faction) =>
		own.every(({ armies }) => armies.includes(faction)),
	);
}

/** A unit of a list, and how many the list has that are set up the same. */
export interface ListedUnit {
	unit: BattleUnit;
	count: number;
}

/** Puts the units of a list that are set up the same together, in the order of the list. */
export function groupListed(listed: BattleUnit[]): ListedUnit[] {
	const groups = new Map<string, ListedUnit>();
	for (const unit of listed) {
		const key = JSON.stringify(unit);
		const count = groups.get(key)?.count ?? 0;
		groups.set(key, { unit, count: count + 1 });
	}
	return [...groups.values()];
}

/**
 * Returns the units of a list to rank, as the list has them, and those that are set up the same just once. Characters
 * that the list doesn't attach to a unit are ranked on their own, and with those of its units that they can join and
 * that have no character yet.
 * @param units Every unit of the catalogue, which says who can join whom.
 */
export function getListCandidates(
	listed: BattleUnit[],
	units: Unit[],
): (ListedUnit & ListCandidate)[] {
	const leads = new Map(units.map(({ id, leads }) => [id, leads]));
	const getLed = ({ parts: [main, ...attached] }: BattleUnit) =>
		main && attached.length === 0 ? (leads.get(main.id) ?? []) : [];
	const distinct = groupListed(listed);
	const characters = distinct
		.map(({ unit }) => unit)
		.filter((unit) => getLed(unit).length > 0);
	return distinct.map(({ unit, count }) => {
		const [main, ...attached] = unit.parts;
		return {
			unit,
			count,
			characters:
				main && attached.length === 0
					? characters.filter((character) =>
							getLed(character).includes(main.id),
						)
					: [],
		};
	});
}

/** The armies that have units to rank, in the order of their names. */
export function getRankedArmies(units: Unit[]): string[] {
	return [...getArmies(units).keys()].filter(
		(army) => !getOwnUnits(units, army).every(canJoin),
	);
}

/** The army of the attacker, which is ranked first. Undefined if it has none, such as a custom unit. */
export function getAttackingArmy(
	{ attacker, detachments }: Battle,
	units: Unit[],
): string | undefined {
	if (!attacker) return undefined;
	const { army } = attacker;
	// A unit can be an ally in the army of its detachments, but a chapter has those of every Space Marine.
	return army && hasDetachments(detachments.attacker, units, army)
		? army
		: getArmy(attacker, detachments.attacker);
}

/** Whether an army can be organised in these detachments. */
function hasDetachments(
	detachments: BattleDetachment[],
	units: Unit[],
	army: string,
): boolean {
	const factions = [army, ...getFactions(units, army)];
	return detachments.every((detachment) => factions.includes(detachment.army));
}

/**
 * The battle that the units of an army are ranked in, as it is but for the attacker's stratagem, which was for another
 * unit, and for the attacker's detachments if the army can't have them.
 */
export function getRankedBattle(
	battle: Battle,
	units: Unit[],
	army: string,
	attackType: AttackType,
): Battle {
	const { attacker: chosen } = battle.detachments;
	return prepareBattle(
		battle,
		attackType,
		hasDetachments(chosen, units, army) ? chosen : [],
	);
}

/**
 * The battle that the units of a list are ranked in, which is like that of an army, but with the detachments of the
 * list. Those that the attacker has too keep the rules that the player switched.
 */
export function getListBattle(
	battle: Battle,
	detachments: Detachment[],
	attackType: AttackType,
): Battle {
	return prepareBattle(
		battle,
		attackType,
		keepSwitchedOf(detachments, battle.detachments.attacker),
	);
}

/**
 * Returns the saved attackers that belong to an army, each with its attack on the defender of a battle. Everything about
 * them is the way that the player saved it, from their weapons to their stratagem, their detachments and the situation.
 * Only the type of attack is that of the battle.
 */
export function getSavedAttacks(
	saved: SavedFight[],
	battle: Battle,
	army: string,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment>,
): SavedAttack[] {
	const units = [...datasheets.values()];
	const catalogue = [datasheets, stratagems, detachments] as const;
	return saved.flatMap((own) => {
		try {
			// The way that the app shows it, such as without a detachment that it can no longer be in.
			const { others: _, ...first } = fitBattle(
				rebuildFight(own.fight, ...catalogue),
				...catalogue,
			);
			if (!belongsTo(first, units, army)) return [];

			const attacker = { ...first, attackType: battle.attackType };
			return { saved: own, attack: replaceSide(battle, attacker, "attacker") };
		} catch {
			// One of its datasheets is gone from the catalogue.
			return [];
		}
	});
}

/**
 * Whether an army can have a saved attacker. Those saved for the army itself can be allies too. A unit that was saved for
 * the army that a chapter belongs to, or for one of its chapters, has to be one of the units that are ranked for this
 * one, in detachments that it can have.
 */
function belongsTo(saved: Battle, units: Unit[], army: string): boolean {
	const own = getAttackingArmy(saved, units);
	if (own === undefined || own === army) return own === army;

	const isRelated =
		getFactions(units, army).includes(own) ||
		getFactions(units, own).includes(army);
	const ranked = new Set(getOwnUnits(units, army).map(({ id }) => id));
	return (
		isRelated &&
		hasDetachments(saved.detachments.attacker, units, army) &&
		Boolean(saved.attacker?.parts.every(({ id }) => ranked.has(id)))
	);
}

/** The battle as it is, but for the attacker's stratagem and detachments, and without other attackers. */
function prepareBattle(
	battle: Battle,
	attackType: AttackType,
	detachments: BattleDetachment[],
): Battle {
	const { others: _, ...first } = battle;
	return {
		...first,
		attackType,
		stratagems: { ...battle.stratagems, attacker: null },
		detachments: { ...battle.detachments, attacker: detachments },
	};
}

/**
 * Sorts the units that can hurt the target by the points that it takes to destroy it, the fewest first. Those whose
 * price isn't known come last, by the damage that they do.
 */
export function sortRankings(rankings: Ranking[]): Ranking[] {
	const getNeeded = ({ needed }: Ranking) => needed ?? Number.POSITIVE_INFINITY;
	return rankings
		.filter(({ damage }) => damage > 0)
		.sort((a, b) =>
			getNeeded(a) === getNeeded(b)
				? b.damage - a.damage
				: getNeeded(a) - getNeeded(b),
		);
}

/**
 * Ranks a unit in the place of the attacker of a battle: on its own, and with the character with which the fewest
 * points destroy the defender. If that's a named one, such as Ghazghkull Thraka, which many players don't have, it's
 * ranked with the best of the others too. Those that can't attack the defender are left out.
 *
 * Each has the weapons that do the most damage to the defender. The rest of the battle is as it is, and the rules of
 * the army are switched as they are for the attacker, but there's no stratagem and no other attacker. The numbers are
 * those of the fight that the battle then has.
 * @param loadouts The characters with their best weapons, by their ids. Those that are missing are added, so that a
 * character that can join several units only needs them once.
 * @param runs How often each of them is played out in the end. Left out for as often as the app does.
 */
export function rankCandidate(
	battle: Battle,
	{ unit, characters }: Candidate,
	army: string,
	loadouts = new Map<string, BattleUnit>(),
	runs?: number,
): Ranking[] {
	const alone = equip(battle, createUnit(unit, army));
	// The weapons that are best for both on their own are enough to choose by.
	const pairs = characters
		.flatMap((datasheet) => {
			const character =
				loadouts.get(datasheet.id) ??
				equip(battle, createUnit(datasheet, army));
			loadouts.set(datasheet.id, character);
			const pair = combineUnits(alone, character);
			const needed = rankUnit(battle, pair, PAIR_RUNS)?.needed;
			const isNamed = datasheet.keywords.includes("EPIC HERO");
			return needed ? { pair, needed, isNamed } : [];
		})
		.sort((a, b) => a.needed - b.needed);
	const best = pairs.slice(0, 1);
	const regular = pairs.filter(({ isNamed }) => !isNamed).slice(0, 1);
	const chosen = [...new Set([...best, ...regular])].map(({ pair }) =>
		equip(battle, pair),
	);
	return [alone, ...chosen].flatMap(
		(equipped) => rankUnit(battle, equipped, runs) ?? [],
	);
}

/**
 * Ranks a unit of a list in the place of the attacker of a battle, with the weapons that the list gives it: on its own,
 * and with the character of the list with which the fewest points destroy the defender. The rest is as for the units
 * of an army.
 */
export function rankListCandidate(
	battle: Battle,
	{ unit, characters }: ListCandidate,
): Ranking[] {
	const alone = switchLikeAttacker(battle, unit);
	const best = characters
		.flatMap((character) => {
			const pair = combineUnits(alone, switchLikeAttacker(battle, character));
			const needed = rankUnit(battle, pair, PAIR_RUNS)?.needed;
			return needed ? { pair, needed } : [];
		})
		.sort((a, b) => a.needed - b.needed)
		.slice(0, 1);
	return [alone, ...best.map(({ pair }) => pair)].flatMap(
		(listed) => rankUnit(battle, listed) ?? [],
	);
}

/**
 * Ranks a saved attacker by its own attack on the defender, just as the app plays it out once the player opens it. It's
 * left out if it can't attack.
 */
export function rankSavedAttack(attack: Battle, id: string): Ranking[] {
	const { attacker, attackType, stratagems } = attack;
	const fight = getFight(attack);
	if (!attacker || !fight) return [];

	const ranking = rankFight(attacker, fight);
	const { attacker: used } = stratagems;
	// The other units attack without a stratagem, so the list says that this one has one.
	const isListed =
		!isUsed(used, "attacker", attackType) ||
		ranking.weapons.some(({ name }) => name === used.name);
	return [
		{
			...ranking,
			weapons: isListed
				? ranking.weapons
				: [...ranking.weapons, { name: used.name, damage: 0 }],
			saved: id,
		},
	];
}

/** Gives a unit its best weapons, with the rules of its army switched as they are for the attacker. */
function equip(battle: Battle, unit: BattleUnit): BattleUnit {
	return findLoadout(battle, switchLikeAttacker(battle, unit));
}

function switchLikeAttacker(
	{ attacker, detachments }: Battle,
	unit: BattleUnit,
): BattleUnit {
	return copySwitched(unit, attacker, detachments.attacker);
}

/**
 * Ranks a unit in the place of the attacker of a battle, just as it is. Null if it can't attack the defender.
 * @param runs How often it's played out. Left out for as often as the app does.
 */
export function rankUnit(
	battle: Battle,
	unit: BattleUnit,
	runs?: number,
): Ranking | null {
	const fight = getFightWith(battle, unit);
	return fight && rankFight(unit, fight, runs);
}

function rankFight(unit: BattleUnit, fight: Fight, runs?: number): Ranking {
	const result = simulate(fight, runs);
	const points = getPoints(unit);
	const damage = result.damage.mean;
	return {
		unit,
		weapons: listWeapons(unit, fight, result),
		points,
		needed:
			points === null
				? null
				: damage > 0
					? points * getActivationsNeeded(fight, result)
					: Number.POSITIVE_INFINITY,
		destroyed: result.destroyed,
		damage,
	};
}

/** The weapons that a unit attacks with, and its rules that inflict mortal wounds, each name once. */
function listWeapons(
	unit: BattleUnit,
	{ attack }: Fight,
	{ weapons }: SimulationResult,
): RankedWeapon[] {
	const names = new Map(unit.weapons.map(({ id, name }) => [id, name]));
	// Weapons that share an id share their result too, so it only counts for the first one.
	const damages = new Map(weapons.map(({ id, damage }) => [id, damage.mean]));
	const listed = new Map<string, RankedWeapon>();
	for (const { id, count, mortalWounds } of attack.weapons) {
		const name = mortalWounds?.name ?? names.get(id);
		if (name === undefined) continue;
		const before = listed.get(name);
		listed.set(name, {
			name,
			...(!mortalWounds && { count: (before?.count ?? 0) + count }),
			damage: (before?.damage ?? 0) + (damages.get(id) ?? 0),
		});
		damages.delete(id);
	}
	return [...listed.values()];
}

/**
 * Finds the loadout with which a unit does the most damage to the defender of a battle, by making the change that does
 * the most more, as long as there is one. Since loadouts are only played out so often to try them, a change has to do
 * clearly more, or likely more after a closer look, unless the models give up nothing for it.
 */
export function findLoadout(battle: Battle, unit: BattleUnit): BattleUnit {
	if (!battle.defender) return unit;

	let current = tryOut(battle, unit, QUICK_RUNS);
	for (let change = 0; change < MAX_CHANGES; change++) {
		const better = findBetter(battle, current);
		if (!better) break;
		current = better;
	}
	return current.unit;
}

/** A loadout, with the damage that it did on average when it was played out, and the standard error of that. */
interface Trial {
	unit: BattleUnit;
	damage: number;
	error: number;
	runs: number;
}

function findBetter(battle: Battle, current: Trial): Trial | null {
	const trials = getChanges(current.unit, battle.attackType)
		.map(({ unit, isFree }) => ({
			...tryOut(battle, unit, QUICK_RUNS),
			isFree,
		}))
		.sort((a, b) => b.damage - a.damage);
	const found =
		trials.find((trial) => isBetter(trial, current, SURE)) ??
		trials.find((trial) => trial.isFree && !isBetter(current, trial, SURE));
	if (found) return found;

	const promising = trials
		.filter((trial) => trial.damage > current.damage)
		.slice(0, CLOSE_LOOKS);
	if (promising.length === 0) return null;
	const base =
		current.runs >= CAREFUL_RUNS
			? current
			: tryOut(battle, current.unit, CAREFUL_RUNS);
	return (
		promising
			.map((trial) => tryOut(battle, trial.unit, CAREFUL_RUNS))
			.sort((a, b) => b.damage - a.damage)
			.find((trial) => isBetter(trial, base, LIKELY)) ?? null
	);
}

function tryOut(battle: Battle, unit: BattleUnit, runs: number): Trial {
	const fight = getFightWith(battle, unit);
	if (!fight) return { unit, damage: 0, error: 0, runs };
	const { damage, runs: done } = simulate(fight, runs);
	return {
		unit,
		damage: damage.mean,
		error: damage.deviation / Math.sqrt(done),
		runs: done,
	};
}

/** Whether a trial did more damage than another, by more than so many standard errors. */
function isBetter(trial: Trial, other: Trial, errors: number): boolean {
	return (
		trial.damage - other.damage > errors * Math.hypot(trial.error, other.error)
	);
}

/** The fight of a battle with another attacker, which has no stratagem yet and attacks alone. */
function getFightWith(battle: Battle, attacker: BattleUnit): Fight | null {
	return getFight({
		...battle,
		attacker,
		stratagems: { ...battle.stratagems, attacker: null },
		others: undefined,
	});
}

/** A changed loadout, and whether the models give up nothing for it. */
interface Change {
	unit: BattleUnit;
	isFree: boolean;
}

/**
 * Returns the changes to a unit's loadout that can add damage with this type of attack: one more of a weapon of this
 * type, as many as the models can have, or the same of wargear. If no model can take one more, those that have the
 * same weapon trade it. Weapons of other types count if they come with one of this type.
 *
 * The models keep their sidearms, which they only use while they're engaged, and weapons without a limit stay as they
 * are, since nobody knows how many the options allow.
 */
function getChanges(unit: BattleUnit, type: AttackType): Change[] {
	const sidearms = new Set(
		getSidearms(unit)
			.flat()
			.map(({ id }) => id),
	);
	const names = new Set(
		unit.weapons
			.filter((weapon) => weapon.type === type)
			.map(({ name }) => name),
	);
	const changes = new Map<string, Change>();
	const own = getLoadoutKey(unit);
	const add = (changed: BattleUnit, isOfType: boolean) => {
		for (const legal of keepRules(unit, changed, type)) {
			const key = getLoadoutKey(legal);
			if (key === own || changes.has(key)) continue;
			changes.set(key, {
				unit: legal,
				isFree: isOfType && gainsOnly(unit, legal),
			});
		}
	};

	for (const weapon of unit.weapons) {
		const isOfType = weapon.type === type;
		const isUseful =
			isOfType || (weapon.comesWith ?? []).some((name) => names.has(name));
		if (
			!isUseful ||
			weapon.custom ||
			!weapon.limit ||
			sidearms.has(weapon.id)
		) {
			continue;
		}
		const count = countOf(unit, weapon);
		const most = getMaxWeaponCount(unit, weapon);
		for (const wanted of getWanted(count, most)) {
			const changed = setWeaponCount(unit, weapon, wanted);
			if (countOf(changed, weapon) > count) add(changed, isOfType);
		}
		if (most > count) continue;
		for (const changed of getTrades(unit, weapon)) add(changed, isOfType);
	}
	for (const wargear of unit.wargear ?? []) {
		// What only works once per battle, such as a token, stays off like the abilities that do.
		const { abilities } = wargear;
		if (abilities.length > 0 && abilities.every(({ optional }) => optional)) {
			continue;
		}
		const count = getWargearCount(unit, wargear);
		for (const wanted of getWanted(count, getMaxWargearCount(unit, wargear))) {
			const changed = setWargearCount(unit, wargear, wanted);
			const fresh = changed.wargear?.find(({ id }) => id === wargear.id);
			if (fresh && getWargearCount(changed, fresh) > count) add(changed, false);
		}
	}
	return [...changes.values()];
}

/**
 * Returns the loadouts in which models with the same weapon, one of them or all, give it up for another one that no
 * model can take otherwise. Giving all of them the same weapon can add the most at first, such as the shotguns of a
 * Scout Squad, and leave nobody to take a single better one, such as its heavy bolter. A character can also make
 * another weapon the best one for all of them. If only one model has a weapon, it could have taken this one instead,
 * so it keeps it.
 */
function getTrades(unit: BattleUnit, weapon: BattleWeapon): BattleUnit[] {
	const count = countOf(unit, weapon);
	return getInterchangeable(unit, weapon)
		.filter(({ id }) => id !== weapon.id)
		.flatMap((other) => {
			const held = countOf(unit, other);
			if (held < 2) return [];
			return [1, held].flatMap((models) => {
				const freed = setWeaponCount(unit, other, held - models);
				const fresh = freed.weapons.find(({ id }) => id === weapon.id);
				const wanted = count + models;
				const changed = fresh && setWeaponCount(freed, fresh, wanted);
				return changed && countOf(changed, weapon) === wanted ? changed : [];
			});
		});
}

/** One more, and as many as there can be. */
function getWanted(count: number, most: number): number[] {
	return [...new Set([count + 1, most])].filter(
		(wanted) => wanted > count && wanted <= most,
	);
}

/** Tells loadouts apart by how many of each weapon and piece of wargear they have. */
function getLoadoutKey(unit: BattleUnit): string {
	return [
		...unit.weapons.map((weapon) => countOf(unit, weapon)),
		...(unit.wargear ?? []).map((wargear) => getWargearCount(unit, wargear)),
	].join(",");
}

/** Whether the models have at least as much of everything after a change. */
function gainsOnly(unit: BattleUnit, changed: BattleUnit): boolean {
	return (
		changed.weapons.every(
			(weapon) => countOf(changed, weapon) >= countOf(unit, weapon),
		) &&
		(changed.wargear ?? []).every((wargear) => {
			const old = unit.wargear?.find(({ id }) => id === wargear.id);
			return (
				!old || getWargearCount(changed, wargear) >= getWargearCount(unit, old)
			);
		})
	);
}

/**
 * Returns the versions of a changed loadout that keep to the rules. A model fights with one of its melee weapons,
 * unless one has [EXTRA ATTACKS], so a model that takes a melee weapon without giving up another one stops using one
 * that it had. Models that aren't Monsters or Vehicles don't shoot with [CLOSE-QUARTERS] weapons and others together,
 * so they don't take one kind next to the other.
 */
function keepRules(
	unit: BattleUnit,
	changed: BattleUnit,
	type: AttackType,
): BattleUnit[] {
	if (type === "ranged") return mixesRanged(unit, changed) ? [] : [changed];

	const allowed = countSpareMelee(unit);
	const excess = countSpareMelee(changed) - allowed;
	if (excess <= 0) return [changed];
	return unit.weapons.flatMap((weapon) => {
		const count = countOf(unit, weapon);
		if (!isOneOfMelee(weapon) || countOf(changed, weapon) !== count) return [];
		const lowered = lower(changed, weapon, excess);
		return lowered && countSpareMelee(lowered) <= allowed ? [lowered] : [];
	});
}

/** Has the models use fewer of a weapon, without taking anything in its place. Null if they can't. */
function lower(
	unit: BattleUnit,
	weapon: BattleWeapon,
	by: number,
): BattleUnit | null {
	const count = countOf(unit, weapon);
	if (count < by) return null;
	const lowered = {
		...unit,
		weapons: unit.weapons.map((other) =>
			other.id === weapon.id ? { ...other, extra: other.extra - by } : other,
		),
	};
	return countOf(lowered, weapon) === count - by ? lowered : null;
}

/** Whether a model can only fight with this melee weapon or another one. */
function isOneOfMelee(weapon: BattleWeapon): boolean {
	return (
		weapon.type === "melee" &&
		!weapon.custom &&
		!hasKeyword(weapon, "EXTRA ATTACKS")
	);
}

/** What is worked out about a loadout, once for each, since every change is compared with the loadout before it. */
const counts = new WeakMap<BattleUnit, Map<string, number>>();
const spareMelee = new WeakMap<BattleUnit, number>();

/** How many of a weapon the models of a unit use. */
function countOf(unit: BattleUnit, weapon: BattleWeapon): number {
	let known = counts.get(unit);
	if (!known) {
		known = new Map(
			unit.weapons.map((other) => [other.id, getWeaponCount(unit, other)]),
		);
		counts.set(unit, known);
	}
	return known.get(weapon.id) ?? 0;
}

/**
 * Counts the melee weapons that models would use next to another one, which they can't. Each weapon goes to the
 * models that have it from the start, and what options add to the models that they offer it to, as far as each model
 * uses one.
 */
function countSpareMelee(unit: BattleUnit): number {
	const known = spareMelee.get(unit);
	if (known !== undefined) return known;

	let spare = 0;
	for (const part of unit.parts) {
		const models = unit.models.filter(
			(model) => model.partId === part.id && model.count > 0,
		);
		const network = new Network();
		const giveTo = (node: string, isTaker: (model: BattleModel) => boolean) => {
			for (const model of models) {
				if (isTaker(model)) network.connect(node, model.id, model.count);
			}
		};
		for (const model of models) network.connect(model.id, "used", model.count);

		let total = 0;
		for (const weapon of unit.weapons) {
			const count = countOf(unit, weapon);
			if (weapon.partId !== part.id || !isOneOfMelee(weapon) || count === 0) {
				continue;
			}
			total += count;
			const held = weapon.carriedBy ?? weapon.usedBy;
			const getHeld = (model: BattleModel) =>
				Math.round(model.count * (held[model.id] ?? 0));
			const owned = models.reduce((sum, model) => sum + getHeld(model), 0);
			network.connect("weapons", `${weapon.id} held`, Math.min(count, owned));
			for (const model of models) {
				network.connect(`${weapon.id} held`, model.id, getHeld(model));
			}

			const added = `${weapon.id} added`;
			network.connect("weapons", added, count - Math.min(count, owned));
			const offers = weapon.limit?.offered ?? [];
			if (offers.length === 0) giveTo(added, () => true);
			for (const [index, offer] of offers.entries()) {
				const node = `${weapon.id} offer ${index}`;
				network.connect(added, node, sumAmounts(unit, part.id, [offer]));
				const taker =
					offer.model === undefined
						? undefined
						: getModelId(part.id, offer.model);
				giveTo(node, ({ id }) => taker === undefined || id === taker);
			}
		}
		spare += total - network.send("weapons", "used");
	}
	spareMelee.set(unit, spare);
	return spare;
}

/**
 * Whether a change would have models that aren't Monsters or Vehicles shoot with [CLOSE-QUARTERS] weapons next to
 * others: some take more ranged weapons in all, and those that can take one of them have the other kind.
 */
function mixesRanged(unit: BattleUnit, changed: BattleUnit): boolean {
	const getTotal = (loadout: BattleUnit) =>
		loadout.weapons.reduce(
			(sum, weapon) =>
				weapon.type === "ranged" ? sum + countOf(loadout, weapon) : sum,
			0,
		);
	if (getTotal(changed) <= getTotal(unit)) return false;

	return changed.weapons.some((weapon) => {
		const old = unit.weapons.find(({ id }) => id === weapon.id);
		const owner = getOwner(changed, weapon);
		if (
			weapon.type !== "ranged" ||
			!owner ||
			isBig(owner) ||
			countOf(changed, weapon) <= (old ? countOf(unit, old) : 0)
		) {
			return false;
		}
		const isClose = hasKeyword(weapon, "CLOSE-QUARTERS");
		const users = getUsers(changed, weapon);
		return changed.weapons.some(
			(other) =>
				other.partId === weapon.partId &&
				other.type === "ranged" &&
				hasKeyword(other, "CLOSE-QUARTERS") !== isClose &&
				countOf(changed, other) > 0 &&
				getUsers(changed, other).some((id) => users.includes(id)),
		);
	});
}

/** The models that can use a weapon: those that have it from the start, and those that options offer it to. */
function getUsers(unit: BattleUnit, weapon: BattleWeapon): string[] {
	const models = unit.models.filter(({ partId }) => partId === weapon.partId);
	const offers = weapon.limit?.offered ?? [];
	const takers = offers.flatMap(({ model }) =>
		model === undefined
			? models.map(({ id }) => id)
			: getModelId(weapon.partId, model),
	);
	const users = models
		.filter(
			({ id }) =>
				(weapon.usedBy[id] ?? 0) > 0 ||
				(weapon.carriedBy?.[id] ?? 0) > 0 ||
				takers.includes(id),
		)
		.map(({ id }) => id);
	return users.length > 0 ? users : models.map(({ id }) => id);
}

function hasKeyword(weapon: BattleWeapon, name: KeywordName): boolean {
	return weapon.profiles.some(({ keywords }) =>
		keywords.some((keyword) => parseKeyword(keyword)?.name === name),
	);
}

/** Edges between named nodes with room for so much to flow through them, which flowing takes up. */
class Network {
	private readonly rooms = new Map<string, Map<string, number>>();

	connect(from: string, to: string, room: number) {
		if (room <= 0) return;
		this.widen(from, to, room);
		this.widen(to, from, 0);
	}

	/** Sends as much as can flow from one node to another, and returns how much that is. */
	send(from: string, to: string): number {
		let sent = 0;
		for (;;) {
			const more = this.push(from, to, Number.POSITIVE_INFINITY, new Set());
			if (more === 0) return sent;
			sent += more;
		}
	}

	private push(
		node: string,
		to: string,
		most: number,
		seen: Set<string>,
	): number {
		if (node === to) return most;
		seen.add(node);
		for (const [next, room] of this.rooms.get(node) ?? []) {
			if (room <= 0 || seen.has(next)) continue;
			const pushed = this.push(next, to, Math.min(most, room), seen);
			if (pushed > 0) {
				this.widen(node, next, -pushed);
				this.widen(next, node, pushed);
				return pushed;
			}
		}
		return 0;
	}

	private widen(from: string, to: string, room: number) {
		const edges = this.rooms.get(from) ?? new Map<string, number>();
		edges.set(to, (edges.get(to) ?? 0) + room);
		this.rooms.set(from, edges);
	}
}
