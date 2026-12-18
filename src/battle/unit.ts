import type { Unit } from "@/catalogue/types";
import {
	type Effect,
	isForAttack,
	isSubstitute,
	type SubstituteEffect,
} from "@/simulation/effects";
import { isSimulated, parseKeyword } from "@/simulation/keywords";
import type { AttackType, WeaponProfile } from "@/simulation/types";
import { getModelId, getPartSize, sumAmounts } from "./amounts";
import { describeEffect } from "./describe";
import { getArmy, isAlly } from "./detachments";
import type {
	BattleAbility,
	BattleDetachment,
	BattleModel,
	BattlePart,
	BattleUnit,
	BattleWargear,
	BattleWeapon,
} from "./types";
import {
	changeWargearCount,
	getChosenWargearCount,
	getMaxWargearCount,
	getStandardCount,
	getWargearCount,
	getWargearCounts,
	getWeaponWargear,
} from "./wargear";

const CUSTOM_PROFILE: WeaponProfile = {
	attacks: "1",
	skill: 3,
	strength: 4,
	ap: 0,
	damage: "1",
	keywords: [],
};

export function createUnit(unit: Unit, army?: string): BattleUnit {
	return attachUnit(
		{ army, parts: [], models: [], weapons: [], abilities: [] },
		unit,
	);
}

/** Adds a character to the unit that it leads or supports. */
export function attachUnit(unit: BattleUnit, attached: Unit): BattleUnit {
	const { id: partId, name, keywords, points, armies, armyRules } = attached;
	const models = attached.models.map((model, index) => ({
		...model,
		id: getModelId(partId, index),
		partId,
	}));
	const byModel = (counts: number[]) =>
		Object.fromEntries(
			models.map((model, index) => [model.id, counts[index] ?? 0]),
		);
	const weapons = attached.weapons.map(
		({ used, carried, ...weapon }, index) => ({
			...weapon,
			id: `${partId}-weapon-${index}`,
			partId,
			usedBy: byModel(used),
			...(carried && { carriedBy: byModel(carried) }),
			extra: 0,
			profile: 0,
			effects: [],
		}),
	);
	const abilities = attached.abilities.map((ability, index) => ({
		...ability,
		id: `${partId}-ability-${index}`,
		partId,
		active: !ability.optional,
	}));
	const wargear = (attached.wargear ?? []).map((item, index) => ({
		...item,
		id: `${partId}-wargear-${index}`,
		partId,
		extra: 0,
	}));

	// Most players sacrifice the regular models before the special ones.
	models.sort((a, b) => b.count - a.count);

	return withWargear(
		{
			...unit,
			parts: [
				...unit.parts,
				{
					id: partId,
					name,
					keywords,
					points,
					armies,
					...(armyRules && { armyRules }),
				},
			],
			models: sortModels([...unit.models, ...models]),
			weapons: [...unit.weapons, ...weapons],
			abilities: [...unit.abilities, ...abilities],
		},
		[...(unit.wargear ?? []), ...wargear],
	);
}

/**
 * Lets a character join a unit of another datasheet, such as one that it can lead. Everything that the
 * player chose for the character comes along, such as its weapons.
 */
export function joinUnit(character: BattleUnit, datasheet: Unit): BattleUnit {
	return combineUnits(createUnit(datasheet, character.army), character);
}

/** Puts a character in a unit, with everything that was chosen for both. */
export function combineUnits(
	unit: BattleUnit,
	character: BattleUnit,
): BattleUnit {
	const switched = { ...unit.switched, ...character.switched };
	return withWargear(
		{
			...unit,
			...(Object.keys(switched).length > 0 && { switched }),
			parts: [...unit.parts, ...character.parts],
			models: sortModels([...unit.models, ...character.models]),
			weapons: [...unit.weapons, ...character.weapons],
			abilities: [...unit.abilities, ...character.abilities],
			...(character.enhancement && { enhancement: character.enhancement }),
		},
		[...(unit.wargear ?? []), ...(character.wargear ?? [])],
	);
}

export function detachUnit(unit: BattleUnit, partId: string): BattleUnit {
	const isLeft = (item: { partId: string }) => item.partId !== partId;
	const { enhancement, ...rest } = unit;
	return withWargear(
		{
			...(enhancement?.bearer === partId ? rest : unit),
			parts: unit.parts.filter(({ id }) => id !== partId),
			models: unit.models.filter(isLeft),
			weapons: unit.weapons.filter(isLeft),
			abilities: unit.abilities.filter(isLeft),
		},
		(unit.wargear ?? []).filter(isLeft),
	);
}

/** Gives a unit its wargear, which is left out if there's none, like on datasheets. */
export function withWargear(
	unit: BattleUnit,
	wargear: BattleWargear[],
): BattleUnit {
	if (wargear.length > 0) return { ...unit, wargear };
	const { wargear: _none, ...rest } = unit;
	return rest;
}

/** A unit without a datasheet, ready to be filled in. */
export function createCustomUnit(name: string): BattleUnit {
	const unit: BattleUnit = {
		parts: [{ id: "custom", name, keywords: ["INFANTRY"], custom: true }],
		models: [],
		weapons: [],
		abilities: [],
	};
	const models = [createModel(unit)];
	return {
		...unit,
		models,
		weapons: (["ranged", "melee"] as const).map((type) => ({
			...createWeapon(unit, type),
			extra: 0,
			usedBy: Object.fromEntries(models.map(({ id }) => [id, 1])),
		})),
	};
}

export function createModel({ parts, models }: BattleUnit): BattleModel {
	const names = models.map(({ name }) => name);
	const [similar] = models;
	return {
		toughness: 4,
		wounds: 1,
		save: 4,
		...similar,
		id: createId(),
		partId: parts[0]?.id ?? "",
		name: getFreeName("Custom model", names),
		count: 1,
		maxCount: 1,
		character: false,
		custom: true,
	};
}

/** A weapon without a datasheet, for the unit or for one of its characters. */
export function createWeapon(
	unit: BattleUnit,
	type: AttackType,
	partId = unit.parts[0]?.id ?? "",
): BattleWeapon {
	const names = unit.weapons
		.filter((weapon) => weapon.type === type)
		.map(({ name }) => name);
	return {
		id: createId(),
		partId,
		name: getFreeName("Custom weapon", names),
		type,
		profiles: [CUSTOM_PROFILE],
		profile: 0,
		replaces: [],
		usedBy: {},
		extra: 1,
		effects: [],
		custom: true,
	};
}

/** Whether an ability that isn't for the whole unit is for these models. */
export function isForModel(
	{ partId, characters }: Pick<BattleAbility, "partId" | "characters">,
	model: BattleModel,
): boolean {
	return characters
		? Boolean(model.character) && model.partId !== partId
		: model.partId === partId;
}

/** Returns the abilities from the datasheets of a unit that matter for this type of attack, or for any without one. */
export function getDatasheetAbilities(
	{ parts, models, abilities }: BattleUnit,
	side: BattleAbility["side"],
	type?: AttackType,
): BattleAbility[] {
	return abilities.filter(
		(ability) =>
			!ability.custom &&
			ability.side === side &&
			(!ability.leading || ability.partId !== parts[0]?.id) &&
			(!ability.characters ||
				models.some((model) => isForModel(ability, model))) &&
			ability.effects.some((effect) => isForAttack(effect, type)),
	);
}

/** Returns what the player has added to every attack of a unit, or to every attack against it. */
export function getModifiers(
	{ abilities }: BattleUnit,
	side: BattleAbility["side"],
): Effect[] {
	return abilities
		.filter((ability) => ability.custom && ability.side === side)
		.flatMap(({ effects }) => effects);
}

/** Adds a modifier, or removes it if it's already there. */
export function toggleModifier(
	unit: BattleUnit,
	side: BattleAbility["side"],
	effect: Effect,
): BattleUnit {
	return setModifiers(
		unit,
		side,
		toggleEffect(getModifiers(unit, side), effect),
	);
}

/** The die that replaces one roll of the unit, or one against it, like a Miracle dice. */
export function getSubstitute(
	unit: BattleUnit,
	side: BattleAbility["side"],
): SubstituteEffect | undefined {
	return getModifiers(unit, side).find(isSubstitute);
}

/** Uses a die for one roll instead of any that the unit used before, or for none. */
export function setSubstitute(
	unit: BattleUnit,
	side: BattleAbility["side"],
	substitute: SubstituteEffect | null,
): BattleUnit {
	const others = getModifiers(unit, side).filter(
		(effect) => !isSubstitute(effect),
	);
	return setModifiers(
		unit,
		side,
		substitute ? [...others, substitute] : others,
	);
}

/** The dice that the army of a unit keeps to use instead of rolling, such as "Miracle dice", if any. */
export function getDice(
	unit: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
	detachments: BattleDetachment[],
): string | undefined {
	const army = getArmy(unit, detachments);
	return unit.parts
		.map(({ id, custom }) => (custom ? undefined : datasheets.get(id)))
		.find((datasheet) => datasheet?.dice && !isAlly(datasheet, army))?.dice;
}

function setModifiers(
	unit: BattleUnit,
	side: BattleAbility["side"],
	modifiers: Effect[],
): BattleUnit {
	return {
		...unit,
		abilities: [
			...unit.abilities.filter(
				(ability) => !ability.custom || ability.side !== side,
			),
			{
				id: `${side}-modifiers`,
				partId: unit.parts[0]?.id ?? "",
				name: "",
				side,
				effects: modifiers,
				active: true,
				custom: true,
			},
		],
	};
}

/** Returns what the player can change about the chosen profile of a weapon. */
export function getWeaponModifiers(weapon: BattleWeapon): Effect[] {
	const keywords = weapon.profiles[weapon.profile]?.keywords ?? [];
	return [
		// Abilities such as Assault don't change the result, so they're left out.
		...keywords
			.filter((keyword) => isSimulated(parseKeyword(keyword)))
			.map((value): Effect => ({ type: "keyword", value })),
		...weapon.effects,
	];
}

/** Changes the abilities of the chosen profile, or the other modifiers of a weapon. */
export function toggleWeaponModifier(
	weapon: BattleWeapon,
	effect: Effect,
): BattleWeapon {
	const { profiles, profile, effects } = weapon;
	if (effect.type !== "keyword") {
		return { ...weapon, effects: toggleEffect(effects, effect) };
	}

	const toggle = (keywords: string[]) =>
		keywords.includes(effect.value)
			? keywords.filter((keyword) => keyword !== effect.value)
			: [...keywords, effect.value];
	return {
		...weapon,
		profiles: profiles.map((other, index) =>
			index === profile
				? { ...other, keywords: toggle(other.keywords) }
				: other,
		),
	};
}

export function hasEffect(effects: Effect[], effect: Effect): boolean {
	const label = describeEffect(effect);
	return effects.some((other) => describeEffect(other) === label);
}

function toggleEffect(effects: Effect[], effect: Effect): Effect[] {
	const label = describeEffect(effect);
	return hasEffect(effects, effect)
		? effects.filter((other) => describeEffect(other) !== label)
		: [...effects, effect];
}

/**
 * Changes the number of models, but never to more than the datasheet allows. Custom ones are removed
 * when none are left.
 */
export function setModelCount(
	unit: BattleUnit,
	model: BattleModel,
	wanted: number,
): BattleUnit {
	const count = Math.max(0, Math.min(wanted, getMaxModelCount(model)));
	return {
		...unit,
		models:
			model.custom && count === 0
				? unit.models.filter(({ id }) => id !== model.id)
				: replaceItem(unit.models, { ...model, count }),
	};
}

/** Custom models have no limit. */
export function getMaxModelCount(model: BattleModel): number {
	return model.custom ? Number.POSITIVE_INFINITY : model.maxCount;
}

/** Brings every model within its limit, which can be lower than when the unit was saved. */
export function fitModels(unit: BattleUnit): BattleUnit {
	const isOver = unit.models.some(
		(model) => model.count > getMaxModelCount(model),
	);
	if (!isOver) return unit;

	return {
		...unit,
		models: unit.models.map((model) => ({
			...model,
			count: Math.min(model.count, getMaxModelCount(model)),
		})),
	};
}

/** Characters are always the last to be attacked, so they come last. */
export function sortModels(models: BattleModel[]): BattleModel[] {
	return [
		...models.filter(({ character }) => !character),
		...models.filter(({ character }) => character),
	];
}

/** Names the datasheets of a unit, such as "Squad + Leader" for a squad that a character leads. */
export function getUnitName(unit: BattleUnit): string {
	return unit.parts.map(({ name }) => name).join(" + ");
}

/** Returns the name of a weapon. It says whose weapon it is if someone else uses the same one. */
export function getWeaponName(unit: BattleUnit, weapon: BattleWeapon): string {
	const isShared =
		!weapon.custom &&
		unit.weapons.some(
			(other) =>
				other.name === weapon.name &&
				other.type === weapon.type &&
				other.partId !== weapon.partId &&
				getWeaponCount(unit, other) > 0,
		);
	const owner = unit.parts.find(({ id }) => id === weapon.partId);
	return isShared ? `${weapon.name} (${owner?.name})` : weapon.name;
}

/** How many of their weapons the models use, for each unit, by the ids, since the same is asked for often. */
const weaponCounts = new WeakMap<BattleUnit, Map<string, number>>();

export function getWeaponCount(unit: BattleUnit, weapon: BattleWeapon): number {
	if (weapon.custom) return getChosenCount(unit, weapon);
	if (weapon.wargear !== undefined) {
		const wargear = getWeaponWargear(unit, weapon);
		return wargear ? getWargearCount(unit, wargear) : 0;
	}

	const counts = weaponCounts.get(unit) ?? new Map<string, number>();
	weaponCounts.set(unit, counts);
	if (!counts.has(weapon.id)) {
		const group = getInterchangeable(unit, weapon);
		for (const [id, count] of getGroupCounts(unit, group)) {
			counts.set(id, count);
		}
	}
	return counts.get(weapon.id) ?? 0;
}

/**
 * Returns the most of a weapon that the models can have: in their free hands, and instead of the
 * weapons that it replaces. Those that come with wargear, such as gun drones, have their own limit.
 * Custom weapons have none.
 */
export function getMaxWeaponCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
): number {
	if (weapon.custom) return Number.POSITIVE_INFINITY;
	if (weapon.wargear !== undefined) {
		const wargear = getWeaponWargear(unit, weapon);
		return wargear ? getMaxWargearCount(unit, wargear) : 0;
	}

	const group = getInterchangeable(unit, weapon);
	const sum = (weapons: BattleWeapon[]) =>
		weapons.reduce((total, other) => total + getWeaponCount(unit, other), 0);
	const replaced = group.filter(({ name }) => weapon.replaces.includes(name));
	const most = Math.min(
		getWeaponCap(unit, weapon),
		getRoomFor(unit, weapon, group) + sum([weapon, ...replaced]),
	);
	return fitSharedRoom(unit, weapon, most);
}

/**
 * Lowers the most of a weapon to what options which offer it among other weapons to choose between have room for, such
 * as "one of the following". Taking more of it can give up weapons that use the same room, such as burst cannons for
 * fusion blasters, so each count is tried as it would turn out. Too many leave something without room.
 */
function fitSharedRoom(
	unit: BattleUnit,
	weapon: BattleWeapon,
	most: number,
): number {
	if (!weapon.limit?.shared?.length) return most;
	let fit = Math.min(most, getSharedCap(unit, weapon));
	// Only giving up a weapon that's offered among others can make more room.
	const canMakeRoom = unit.weapons.some(
		(other) =>
			other.partId === weapon.partId &&
			weapon.replaces.includes(other.name) &&
			Boolean(other.limit?.shared?.length),
	);
	if (!canMakeRoom) return fit;

	const excess = getPartExcess(unit, weapon.partId);
	while (fit < most) {
		const changed = putWeaponCount(unit, weapon, fit + 1, false);
		if (getPartExcess(changed, weapon.partId) > excess) break;
		fit++;
	}
	return Math.min(most, fit);
}

/**
 * Returns the most of a weapon that the wargear options allow, whatever the other weapons are: the ones
 * the models carry, and the ones that they can take. Never fewer than they use by default.
 */
function getWeaponCap(unit: BattleUnit, weapon: BattleWeapon): number {
	const { limit, partId } = weapon;
	if (!limit) return Number.POSITIVE_INFINITY;

	const offered = sumAmounts(unit, partId, limit.offered);
	const allowed = limit.max
		? Math.min(offered, sumAmounts(unit, partId, limit.max))
		: offered;
	const cap = getCarriedCount(unit, weapon) + allowed;
	return Math.max(
		getDefaultCount(unit, weapon),
		limit.unique ? Math.min(cap, getPartSize(unit, partId)) : cap,
	);
}

/**
 * Returns the most of a weapon that options which offer it among others to choose between allow while the other
 * weapons stay as they are: what the other options allow of it, and what fits in the room of those options.
 */
function getSharedCap(unit: BattleUnit, weapon: BattleWeapon): number {
	const { choices, fits } = getSharedRoom(unit, weapon.partId);
	const others = [...fits].filter(([name]) => name !== weapon.name);
	const fit = shareRoom(choices, [
		...others,
		[weapon.name, Number.POSITIVE_INFINITY],
	]).get(weapon.name);
	return Math.max(
		getWeaponCount(unit, weapon),
		getCarriedCount(unit, weapon) + getFreeAllowance(unit, weapon) + (fit ?? 0),
	);
}

/**
 * Returns how many of a weapon the players chose that options which offer it among others to choose between have no
 * room for, next to the weapons before it in the list. Those come first.
 */
function getSharedExcess(unit: BattleUnit, weapon: BattleWeapon): number {
	if (!weapon.limit?.shared?.length) return 0;
	const { demands, fits } = getSharedRoom(unit, weapon.partId);
	const fit = fits.get(weapon.name) ?? 0;
	return Math.max(0, (demands.get(weapon.id) ?? 0) - fit);
}

/** How many weapons of a part that the players chose the options which offer them to choose between have no room for. */
function getPartExcess(unit: BattleUnit, partId: string): number {
	const { wanted, fits } = getSharedRoom(unit, partId);
	return wanted.reduce(
		(sum, [name, count]) => sum + Math.max(0, count - (fits.get(name) ?? 0)),
		0,
	);
}

/**
 * The options of a part that offer weapons to choose between, how many of each weapon the models want from them, by
 * name, and how many of those fit in their room.
 */
interface SharedRoom {
	choices: Choices;
	demands: Map<string, number>;
	wanted: [string, number][];
	fits: Map<string, number>;
}

/** What was worked out about the room of options, for each unit and part, since the same is asked for often. */
const sharedRooms = new WeakMap<BattleUnit, Map<string, SharedRoom>>();

/** Returns how many weapons of a part fit in the room of the options that offer them, in the order of the list. */
function getSharedRoom(unit: BattleUnit, partId: string): SharedRoom {
	const parts = sharedRooms.get(unit) ?? new Map<string, SharedRoom>();
	sharedRooms.set(unit, parts);
	const known = parts.get(partId);
	if (known) return known;

	const choices = getChoices(unit, partId);
	const room = {
		choices,
		demands: choices.demands,
		wanted: choices.wanted,
		fits: shareRoom(choices, choices.wanted),
	};
	parts.set(partId, room);
	return room;
}

/** Weapons of a part that options offer to choose between, and the room of those options. */
interface Choices {
	/** How many of each weapon the models want from these options, by its id. */
	demands: Map<string, number>;
	/** How many of each weapon each option allows, by the name of the weapon and the option. */
	offers: Map<string, Map<number, number>>;
	/** How many of their weapons each option allows in all. */
	rooms: Map<number, number>;
	/** How many of each weapon the models want from these options, by its name, in the order of the list. */
	wanted: [string, number][];
}

/**
 * Returns the weapons of a part that options offer to choose between, by their names, so that weapons such as spears,
 * which can shoot as well as fight, count once.
 */
function getChoices(unit: BattleUnit, partId: string): Choices {
	const offers = new Map<string, Map<number, number>>();
	const rooms = new Map<number, number>();
	const demands = new Map<string, number>();
	const wanted = new Map<string, number>();
	for (const weapon of unit.weapons) {
		const shared = weapon.limit?.shared ?? [];
		if (weapon.partId !== partId || weapon.custom || shared.length === 0) {
			continue;
		}
		if (weapon.wargear !== undefined) continue;

		const own = offers.get(weapon.name) ?? new Map<number, number>();
		for (const { option, amount, room } of shared) {
			const allowed = sumAmounts(unit, partId, [amount]);
			own.set(option, Math.max(own.get(option) ?? 0, allowed));
			const total = sumAmounts(unit, partId, [room]);
			rooms.set(option, Math.max(rooms.get(option) ?? 0, total));
		}
		offers.set(weapon.name, own);
		const demand = getSharedDemand(unit, weapon);
		demands.set(weapon.id, demand);
		wanted.set(weapon.name, Math.max(wanted.get(weapon.name) ?? 0, demand));
	}
	return { demands, offers, rooms, wanted: [...wanted] };
}

/**
 * Returns how many of a weapon the options that offer it among others to choose between have to make room for: those
 * that the players chose beyond what the models carry and what other options allow, as far as its own limit allows.
 */
function getSharedDemand(unit: BattleUnit, weapon: BattleWeapon): number {
	const chosen = Math.min(
		getChosenCount(unit, weapon),
		getWeaponCap(unit, weapon),
	);
	return Math.max(
		0,
		chosen - getCarriedCount(unit, weapon) - getFreeAllowance(unit, weapon),
	);
}

/** How many of a weapon the options that don't offer it among others to choose between allow. */
function getFreeAllowance(unit: BattleUnit, weapon: BattleWeapon): number {
	const { limit, partId } = weapon;
	if (!limit) return 0;
	const shared = (limit.shared ?? []).map(({ amount }) => amount);
	return Math.max(
		0,
		sumAmounts(unit, partId, limit.offered) - sumAmounts(unit, partId, shared),
	);
}

/**
 * Shares out the room of options among the weapons that they offer, one weapon at a time in the order given, and
 * returns how many of each fit. To make room, a weapon that another option offers too moves there.
 */
function shareRoom(
	{ offers, rooms }: Choices,
	wanted: [string, number][],
): Map<string, number> {
	const placed = new Map<string, Map<number, number>>();
	const used = new Map<number, number>();
	const getPlaced = (name: string, option: number) =>
		placed.get(name)?.get(option) ?? 0;
	const move = (name: string, option: number, count: number) => {
		const own = placed.get(name) ?? new Map<number, number>();
		own.set(option, getPlaced(name, option) + count);
		placed.set(name, own);
		used.set(option, (used.get(option) ?? 0) + count);
	};
	// Each option is tried once for each weapon that's placed, so that this ends.
	const place = (name: string, tried: Set<number>): boolean => {
		for (const [option, most] of offers.get(name) ?? []) {
			if (tried.has(option) || getPlaced(name, option) >= most) continue;
			tried.add(option);
			const hasRoom =
				(used.get(option) ?? 0) < (rooms.get(option) ?? 0) ||
				[...placed.keys()].some((other) => {
					if (getPlaced(other, option) <= 0 || !place(other, tried)) {
						return false;
					}
					move(other, option, -1);
					return true;
				});
			if (hasRoom) {
				move(name, option, 1);
				return true;
			}
		}
		return false;
	};

	const fits = new Map<string, number>();
	for (const [name, count] of wanted) {
		let fit = 0;
		while (fit < count && place(name, new Set())) fit++;
		fits.set(name, (fits.get(name) ?? 0) + fit);
	}
	return fits;
}

/** How many of a weapon the player has chosen, which can be more than the models can hold. */
function getChosenCount(unit: BattleUnit, weapon: BattleWeapon): number {
	return Math.max(0, getDefaultCount(unit, weapon) + weapon.extra);
}

/**
 * Returns how many of each weapon of a group are used. What the options no longer allow, such as the special
 * weapons of a unit that has become too small for them, is left out, and the models have the weapons that it
 * replaced instead, as far as they have room for them. If they can't hold all that were chosen, for example
 * after some of them were removed, the weapons that were added are left out first.
 */
function getGroupCounts(
	unit: BattleUnit,
	group: BattleWeapon[],
): Map<string, number> {
	const counts = new Map(
		group.map((weapon) => [
			weapon.id,
			getChosenCount(unit, weapon) - getLeftOutCount(unit, weapon),
		]),
	);
	const slots = getSlots(unit, group);
	const getTotal = () =>
		[...counts.values()].reduce((sum, count) => sum + count, 0);
	let room = slots - getTotal();
	for (const { names, count } of getLeftOut(unit, group)) {
		let left = Math.min(count, room);
		for (const weapon of group) {
			if (left <= 0) break;
			if (!names.includes(weapon.name)) continue;
			const used = counts.get(weapon.id) ?? 0;
			const back = Math.min(
				left,
				Math.max(0, getDefaultCount(unit, weapon) - used),
			);
			counts.set(weapon.id, used + back);
			left -= back;
			room -= back;
		}
	}

	let excess = getTotal() - slots;
	for (const weapon of [...group].reverse()) {
		if (excess <= 0) break;
		const count = counts.get(weapon.id) ?? 0;
		const added = Math.max(0, count - getDefaultCount(unit, weapon));
		const removed = Math.min(excess, added);
		counts.set(weapon.id, count - removed);
		excess -= removed;
	}
	return counts;
}

/**
 * Returns what the players chose that the options no longer allow, such as a special weapon of a unit that has
 * become too small for it, with the weapons of a group that it replaced, by their names. The models get those
 * back. That's because what the counts leave out doesn't take any room from them either.
 */
function getLeftOut(
	unit: BattleUnit,
	group: BattleWeapon[],
): { names: string[]; count: number }[] {
	const [first] = group;
	if (!first) return [];
	const names = group.map(({ name }) => name);

	const weapons = unit.weapons.flatMap((weapon) => {
		if (weapon.partId !== first.partId || weapon.custom) return [];
		if (weapon.wargear !== undefined) return [];
		const replaced =
			weapon.type === first.type
				? weapon.replaces
				: getOtherReplaced(unit, weapon);
		// Those that came as extra weapons with what's left out replaced nothing.
		const count = getLeftOutCount(unit, weapon, true);
		return count > 0 && replaced.some((name) => names.includes(name))
			? { names: replaced, count }
			: [];
	});
	const wargear = unit.wargear ?? [];
	const counts =
		wargear.length > 0 ? getWargearCounts(unit) : new Map<string, number>();
	const pieces = wargear.flatMap((piece) => {
		const { id, partId, replaces = [] } = piece;
		if (partId !== first.partId) return [];
		const count = getChosenWargearCount(unit, piece) - (counts.get(id) ?? 0);
		return count > 0 && replaces.some((name) => names.includes(name))
			? { names: replaces, count }
			: [];
	});
	return [...weapons, ...pieces];
}

/**
 * Returns how many of a weapon the players chose that the options no longer allow, such as the special weapons
 * of a unit that has become too small for them. The weapons that came with those, such as the torturer's tools
 * of hexrifles, go with them, or only those that came in place of something if that's asked for.
 */
function getLeftOutCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
	inPlace = false,
): number {
	const getExcess = (other: BattleWeapon) =>
		Math.max(0, getChosenCount(unit, other) - getWeaponCap(unit, other)) +
		getSharedExcess(unit, other);
	const partners = unit.weapons.reduce((sum, other) => {
		const companions = (inPlace ? other.comesInPlace : other.comesWith) ?? [];
		return other.partId === weapon.partId && companions.includes(weapon.name)
			? sum + getExcess(other)
			: sum;
	}, 0);
	const added = Math.max(
		0,
		getChosenCount(unit, weapon) - getDefaultCount(unit, weapon),
	);
	return Math.max(getExcess(weapon), Math.min(partners, added));
}

/**
 * Returns how many weapons of a group the models can use together: as many as they use by default, or
 * as many as they carry if they don't use any of them by default, like pistols. Options such as "This
 * model can be equipped with up to three of the following" add more.
 */
function getSlots(unit: BattleUnit, group: BattleWeapon[]): number {
	const partId = group[0]?.partId ?? "";
	const isAdded = group.some(({ added = [] }) => added.length > 0);
	const extra = getAddedSlots(unit, group);
	const sum = (count: (weapon: BattleWeapon) => number) =>
		group.reduce((total, weapon) => total + count(weapon), 0);

	// What the models have taken instead of these weapons, such as paired krumpas, takes their room.
	const taken = getTakenInPlace(unit, group);

	const used = sum((weapon) => getDefaultCount(unit, weapon));
	if (used > 0) return used + extra - taken;
	const carried = sum((weapon) => getCarriedCount(unit, weapon));
	if (carried > 0 || isAdded) return carried + extra - taken;
	// Without any of that, no option for these weapons was understood.
	return getPartSize(unit, partId) - taken;
}

/** How many more weapons of a group the options that give models more weapons than they give up allow. */
function getAddedSlots(unit: BattleUnit, group: BattleWeapon[]): number {
	const additions = new Map(
		group.flatMap(({ added = [] }) =>
			added.map(({ option, amount }) => [option, amount]),
		),
	);
	return sumAmounts(unit, group[0]?.partId ?? "", [...additions.values()]);
}

/** How many weapons of a group the models could still take without giving any up. */
export function getFreeSlots(unit: BattleUnit, group: BattleWeapon[]): number {
	return group.reduce(
		(sum, other) => sum - getWeaponCount(unit, other),
		getSlots(unit, group),
	);
}

/**
 * How many weapons of a group the models could still take in place of those that they've given up. The room of
 * options that give models more weapons than they give up, such as a second storm bolter, is left out: only the
 * weapons that those options add can use it. Those that came in place of others, such as the torturer's tools of
 * hexrifles, don't.
 */
function getFreeHands(unit: BattleUnit, group: BattleWeapon[]): number {
	const free = getFreeSlots(unit, group);
	const room = getAddedSlots(unit, group);
	if (room === 0) return free;

	const added = group.reduce(
		(sum, weapon) =>
			weapon.added?.length
				? sum +
					Math.max(
						0,
						getWeaponCount(unit, weapon) -
							getDefaultCount(unit, weapon) -
							getCameInPlace(unit, weapon),
					)
				: sum,
		0,
	);
	return free - room + Math.min(room, added);
}

/** How many of a weapon came with others in place of what the models gave up, like the tools of hexrifles. */
function getCameInPlace(unit: BattleUnit, weapon: BattleWeapon): number {
	return unit.weapons.reduce(
		(sum, other) =>
			other.partId === weapon.partId &&
			other.comesInPlace?.includes(weapon.name)
				? sum +
					Math.max(
						0,
						getWeaponCount(unit, other) - getDefaultCount(unit, other),
					)
				: sum,
		0,
	);
}

/** How many more of a weapon the models can take without giving up the weapons that it replaces. */
function getRoomFor(
	unit: BattleUnit,
	weapon: BattleWeapon,
	group: BattleWeapon[],
): number {
	return weapon.added?.length
		? getFreeSlots(unit, group)
		: getFreeHands(unit, group);
}

/**
 * Returns how many places of a group's weapons the models have filled with something else: wargear, such as
 * paired krumpas instead of kustom shootas, and weapons of another type, such as a big choppa instead of a
 * kustom krumpa and a kustom shoota. What they have from the start doesn't count, because the weapons that
 * they have from the start leave room for it already.
 */
function getTakenInPlace(unit: BattleUnit, group: BattleWeapon[]): number {
	const [first] = group;
	if (!first) return 0;
	const names = group.map(({ name }) => name);
	const isInPlace = (replaced: string[]) =>
		replaced.some((name) => names.includes(name));

	const weapons = unit.weapons.filter(
		(other) =>
			other.partId === first.partId &&
			other.type !== first.type &&
			!other.custom &&
			other.wargear === undefined &&
			isInPlace(getOtherReplaced(unit, other)),
	);
	const wargear = (unit.wargear ?? []).filter(
		(other) => other.partId === first.partId && isInPlace(other.replaces ?? []),
	);
	const counts = wargear.length > 0 ? getWargearCounts(unit) : new Map();
	// Chosen counts, because the counts of weapons depend on this.
	const taken = weapons.reduce(
		(sum, other) =>
			sum +
			Math.max(
				0,
				getChosenCount(unit, other) -
					getLeftOutCount(unit, other) -
					getDefaultCount(unit, other),
			),
		0,
	);
	return wargear.reduce(
		(sum, other) =>
			sum +
			Math.max(0, (counts.get(other.id) ?? 0) - getStandardCount(unit, other)),
		taken,
	);
}

/** The weapons of other types that a model gives up to take a weapon, such as the kustom shoota of a big choppa. */
function getOtherReplaced(unit: BattleUnit, weapon: BattleWeapon): string[] {
	return weapon.replaces.filter(
		(name) =>
			!unit.weapons.some(
				(other) =>
					other.partId === weapon.partId &&
					other.type === weapon.type &&
					other.name === name,
			),
	);
}

function getDefaultCount(unit: BattleUnit, { usedBy }: BattleWeapon): number {
	return countByModel(unit, usedBy);
}

function getCarriedCount(unit: BattleUnit, weapon: BattleWeapon): number {
	return countByModel(unit, weapon.carriedBy ?? weapon.usedBy);
}

function countByModel(unit: BattleUnit, counts: Record<string, number>) {
	const count = unit.models.reduce(
		(sum, model) => sum + model.count * (counts[model.id] ?? 0),
		0,
	);
	return Math.round(count);
}

/**
 * Changes how many of a weapon are used, but never to more than the models can have. A model that takes
 * a new weapon gives up its old one, unless it has a free hand for it. Weapons of wargear, such as those
 * of gun drones, change how much of it the models have, and wargear that comes with a weapon, such as the
 * storm shield of a thunder hammer, goes with it. Custom weapons are removed when none are left.
 */
export function setWeaponCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
	wanted: number,
): BattleUnit {
	if (weapon.wargear !== undefined) {
		const wargear = getWeaponWargear(unit, weapon);
		return wargear ? setWargearCount(unit, wargear, wanted) : unit;
	}

	const changed = changeWeaponCount(unit, weapon, wanted);
	const fresh = changed.weapons.find(({ id }) => id === weapon.id);
	if (!fresh) return changed;
	const change = getWeaponCount(changed, fresh) - getWeaponCount(unit, weapon);
	if (change === 0) return changed;

	// Weapons that come with it, such as the power fist of an assault cannon, go with it.
	const armed = (weapon.comesWith ?? []).reduce((result, name) => {
		const other = findWeapon(result, weapon.partId, name);
		if (!other) return result;
		const count = getWeaponCount(result, other) + change;
		const inPlace = weapon.comesInPlace?.includes(name) ?? false;
		return changeWeaponCount(result, other, count, inPlace);
	}, changed);
	// So does wargear that comes with it, such as the storm shield of a thunder hammer.
	return (armed.wargear ?? [])
		.filter(
			({ partId, comesWith = [] }) =>
				partId === weapon.partId && comesWith.includes(weapon.name),
		)
		.reduce((equipped, { id }) => {
			const wargear = equipped.wargear?.find((other) => other.id === id);
			if (!wargear) return equipped;
			const count = getWargearCount(equipped, wargear) + change;
			return swapForWargear(equipped, wargear, count);
		}, armed);
}

/** Finds a weapon of the datasheet of a part by its name. */
function findWeapon(
	unit: BattleUnit,
	partId: string,
	name: string,
): BattleWeapon | undefined {
	return unit.weapons.find(
		(weapon) =>
			weapon.partId === partId &&
			weapon.name === name &&
			!weapon.custom &&
			weapon.wargear === undefined,
	);
}

/**
 * Changes how many pieces of a wargear the models have, but never to more than they can have. They give up
 * what it replaces to make room for it, such as their slabshields for brute shields or their kustom shootas
 * for paired krumpas, and take the weapons that come with it, such as the thunder hammer of a storm shield.
 * When they give the wargear up, they take back what they gave up for it.
 */
export function setWargearCount(
	unit: BattleUnit,
	wargear: BattleWargear,
	wanted: number,
): BattleUnit {
	const swapped = swapForWargear(unit, wargear, wanted);
	const change =
		getWargearCount(swapped, wargear) - getWargearCount(unit, wargear);
	if (change === 0) return swapped;

	// The weapons that come with it take the place of what they replace themselves.
	const names = wargear.comesWith ?? [];
	return names.reduce((armed, name) => {
		const weapon = findWeapon(armed, wargear.partId, name);
		if (!weapon) return armed;
		return changeWeaponCount(
			armed,
			weapon,
			getWeaponCount(armed, weapon) + change,
		);
	}, swapped);
}

/**
 * Changes how many pieces of a wargear the models have, and gives up the weapons that it replaces, such as
 * the kustom shoota of paired krumpas, or takes them back when the models give some of it up.
 */
function swapForWargear(
	unit: BattleUnit,
	wargear: BattleWargear,
	wanted: number,
): BattleUnit {
	const changed = changeWargearCount(unit, wargear, wanted);
	const change =
		getWargearCount(changed, wargear) - getWargearCount(unit, wargear);
	const names = wargear.replaces ?? [];
	return giveUp(
		changed,
		getSwapsInPlace(unit, changed, wargear.partId, names, change),
	);
}

/** Gives up as many of each weapon, by its id, as the swaps say, or takes them back. */
function giveUp(unit: BattleUnit, swaps: Map<string, number>): BattleUnit {
	if (swaps.size === 0) return unit;
	return {
		...unit,
		weapons: unit.weapons.map((weapon) => {
			const given = swaps.get(weapon.id);
			return given ? { ...weapon, extra: weapon.extra - given } : weapon;
		}),
	};
}

/**
 * Returns how many of the weapons that something replaces the models give up when they take more of it, by
 * their ids, such as the kustom shoota of paired krumpas or of a big choppa. Models with a free hand don't
 * need to give anything up. Returns how many they take back, as negative numbers, when they give some of it
 * up: what it replaced comes back where there is room for it once it's gone, which there isn't if the
 * models had something else instead, such as a kombi-rokkit, unless they gave all of it up.
 */
function getSwapsInPlace(
	unit: BattleUnit,
	changed: BattleUnit,
	partId: string,
	names: string[],
	change: number,
): Map<string, number> {
	const swaps = new Map<string, number>();
	if (change === 0 || names.length === 0) return swaps;

	const replaced = unit.weapons.filter(
		(weapon) =>
			weapon.partId === partId &&
			!weapon.custom &&
			weapon.wargear === undefined &&
			names.includes(weapon.name),
	);
	for (const weapon of replaced) {
		if (change > 0) {
			const free = getFreeHands(unit, getInterchangeable(unit, weapon));
			const given = Math.min(
				getWeaponCount(unit, weapon),
				change - Math.max(0, free),
			);
			if (given > 0) swaps.set(weapon.id, given);
			continue;
		}
		// One that the models gave up entirely doesn't come back without the player asking for it.
		if (getWeaponCount(unit, weapon) <= 0) continue;
		const current =
			changed.weapons.find(({ id }) => id === weapon.id) ?? weapon;
		const free = getFreeHands(changed, getInterchangeable(changed, current));
		// Models only take back the weapons that they gave up.
		const taken = Math.min(-change, -weapon.extra, free);
		if (taken > 0) swaps.set(weapon.id, -taken);
	}
	return swaps;
}

/**
 * Changes how many of a weapon are used, as setWeaponCount() does, but leaves the wargear that comes with it
 * as it is. A weapon that comes in place of another, such as the torturer's tool of a hexrifle, always takes
 * the place of what it replaces, even if an option can add it too.
 */
export function changeWeaponCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
	wanted: number,
	inPlace = false,
): BattleUnit {
	const count = Math.max(0, Math.min(wanted, getMaxWeaponCount(unit, weapon)));
	return putWeaponCount(unit, weapon, count, inPlace);
}

/** Changes how many of a weapon are used, as changeWeaponCount() does, to a count that the models can have. */
function putWeaponCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
	count: number,
	inPlace: boolean,
): BattleUnit {
	if (weapon.custom && count === 0) {
		return {
			...unit,
			weapons: unit.weapons.filter(({ id }) => id !== weapon.id),
		};
	}

	const change = count - getWeaponCount(unit, weapon);
	const swaps = getSwaps(unit, weapon, change, inPlace);
	const swapped = [...swaps.values()].reduce((sum, given) => sum + given, 0);

	const changed: BattleUnit = {
		...unit,
		weapons: unit.weapons.map((other) => {
			if (other.id === weapon.id) {
				return { ...other, extra: count - getDefaultCount(unit, other) };
			}
			if (other.partId !== weapon.partId) return other;

			// Weapons such as spears can shoot as well as fight, so both are swapped.
			const given = swaps.get(other.name);
			if (given) return { ...other, extra: other.extra - given };
			if (other.name === weapon.name) {
				return { ...other, extra: other.extra + swapped };
			}
			return other;
		}),
	};
	// Weapons of other types that it replaces, such as the kustom shoota of a big choppa, are given up too.
	const names = getOtherReplaced(unit, weapon);
	return giveUp(
		changed,
		getSwapsInPlace(unit, changed, weapon.partId, names, change),
	);
}

/**
 * Returns how many of each weapon the models give up when they take more of a weapon, or how many they
 * take back (as a negative number) when they give some of it up. A weapon that comes in place of another
 * doesn't use the room that options add.
 */
function getSwaps(
	unit: BattleUnit,
	weapon: BattleWeapon,
	change: number,
	inPlace: boolean,
): Map<string, number> {
	const swaps = new Map<string, number>();
	const replaced = unit.weapons.filter(
		(other) =>
			other.partId === weapon.partId &&
			other.type === weapon.type &&
			weapon.replaces.includes(other.name),
	);
	// The models have a free hand if they've given up some of these weapons without taking others.
	const group = getInterchangeable(unit, weapon);
	const free = inPlace
		? getFreeHands(unit, group)
		: getRoomFor(unit, weapon, group);

	if (change > 0) {
		let needed = change - Math.max(0, free);
		for (const other of replaced) {
			const given = Math.min(needed, getWeaponCount(unit, other));
			if (given <= 0) continue;
			swaps.set(other.name, given);
			needed -= given;
		}
	} else if (change < 0 && (inPlace || free <= 0)) {
		// Models only take back the weapons that they gave up for this one, which it took the place of if it came
		// in place of them. One that they gave up entirely doesn't come back without the player asking for it, which
		// would be unexpected, such as a commander's burst cannon when one of its extra weapons is removed.
		let returned = Math.min(-change, weapon.extra);
		for (const other of replaced) {
			const taken = Math.min(returned, -other.extra);
			if (taken <= 0 || getWeaponCount(unit, other) <= 0) continue;
			swaps.set(other.name, -taken);
			returned -= taken;
		}
	}
	return swaps;
}

/**
 * Returns the weapons that can take each other's place, such as a rifle and the special weapons that
 * replace it. Together, the models can hold as many of them as they do at first.
 */
export function getInterchangeable(
	unit: BattleUnit,
	weapon: BattleWeapon,
): BattleWeapon[] {
	// Weapons that come with wargear don't take anyone's hands.
	const candidates = unit.weapons.filter(
		(other) =>
			other.partId === weapon.partId &&
			other.type === weapon.type &&
			other.wargear === undefined,
	);
	const group = [weapon];
	for (let index = 0; index < group.length; index++) {
		const current = group[index];
		if (!current) break;
		for (const other of candidates) {
			const isLinked =
				current.replaces.includes(other.name) ||
				other.replaces.includes(current.name) ||
				// Options such as "up to three of the following" add weapons that share extra hands.
				(current.added ?? []).some(({ option }) =>
					other.added?.some((addition) => addition.option === option),
				);
			if (isLinked && !group.includes(other)) group.push(other);
		}
	}
	// In the order of the list, so that it's the same whichever weapon it starts from.
	return candidates.filter((other) => group.includes(other));
}

/**
 * Returns the weapons or abilities of each part of a unit, in the order of the parts. Anything whose part
 * is gone belongs to the first one.
 */
export function groupByPart<T extends { partId: string }>(
	parts: BattlePart[],
	items: T[],
): { part: BattlePart; items: T[] }[] {
	return parts.map((part, index) => ({
		part,
		items: items.filter((item) => getPartIndex(parts, item) === index),
	}));
}

/** Puts weapons in the order in which they attack: those of the unit first, then each character's. */
export function sortByPart<T extends { partId: string }>(
	parts: BattlePart[],
	items: T[],
): T[] {
	return [...items].sort(
		(a, b) => getPartIndex(parts, a) - getPartIndex(parts, b),
	);
}

function getPartIndex(parts: BattlePart[], { partId }: { partId: string }) {
	return Math.max(
		0,
		parts.findIndex(({ id }) => id === partId),
	);
}

/** Puts some of the items in a new order, in the places that they had among all of them. */
export function reorderItems<T>(items: T[], sorted: T[]): T[] {
	const next = sorted.values();
	return items.map((item) =>
		sorted.includes(item) ? (next.next().value ?? item) : item,
	);
}

export function replaceItem<T extends { id: string }>(
	items: T[],
	item: T,
): T[] {
	return items.map((other) => (other.id === item.id ? item : other));
}

/** Returns "Custom weapon", or "Custom weapon 2" if that's taken, and so on. */
function getFreeName(name: string, taken: string[]): string {
	let number = 1;
	while (taken.includes(number === 1 ? name : `${name} ${number}`)) number++;
	return number === 1 ? name : `${name} ${number}`;
}

function createId(): string {
	return Math.random().toString(36).slice(2);
}
