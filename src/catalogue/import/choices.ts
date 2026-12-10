import type { AttackType } from "@/simulation/types";
import type { Amount, Unit, WeaponChoice, WeaponGroup } from "../types";
import { findItems, getAlternatives, parseOptions, without } from "./options";
import type { Row } from "./tables";

type Datasheet = Pick<Unit, "models" | "weapons" | "wargear">;

/** A wargear option, by the names of the weapons and wargear that it's about. */
interface NamedOption {
	/** Each thing that the models can give up, as in "power sword or shuriken rifle". Empty if they only take more. */
	given: string[][];
	/** What each choice gives, with a name for each of what it gives, such as two for "2 lascannons". */
	choices: string[][];
	takers?: Amount;
	picks: number;
}

/** A choice that gives weapons of one type, with what the models really give up for it. */
interface Swap {
	option: NamedOption;
	/** The option's place in the list, which tells the options apart. */
	index: number;
	gave: string[];
	taken: string[];
}

/**
 * Groups the weapons of a unit the way that its full profile shows them, from the wargear options of its datasheet.
 * Each weapon that the models have comes with the choices that replace it, and weapons that they give up together, such
 * as a bolter and a pistol for a plasma pistol, share a group. Weapons that models can take besides their own, or in
 * place of weapons of the other type, come after them, in a group for each option. Weapons that no option that's
 * understood offers stay on their own.
 */
export function groupWeapons(unit: Datasheet, rows: Row[]): WeaponGroup[] {
	const names = [
		...new Set(
			[...unit.weapons, ...(unit.wargear ?? [])].map(({ name }) => name),
		),
	];
	const options = parseOptions(rows, unit.models).options.flatMap(
		(option): NamedOption | [] => {
			if (option.kind === "other") return [];
			const takers = option.takers && getTakers(option.takers, unit);
			return {
				given: getAlternatives(option.given, names).filter(
					(given) => given.length > 0,
				),
				choices: option.texts.map((text) => findItems(text, names)),
				...(takers && { takers }),
				picks: option.picks,
			};
		},
	);
	return (["ranged", "melee"] as const).flatMap((type) =>
		groupType(unit, type, options),
	);
}

/** Leaves out who can take an option if every model can. */
function getTakers(takers: Amount, { models }: Datasheet): Amount | undefined {
	const { count, per, model, size } = takers;
	if (count !== 1 || size) return takers;
	// "Any number of models", or "This model" of a unit of one model.
	const isEveryone =
		model === undefined
			? per === 1 ||
				(per === undefined && models.length === 1 && models[0]?.maxCount === 1)
			: (per === undefined || per === 1) && models.length === 1;
	return isEveryone ? undefined : takers;
}

function groupType(
	unit: Datasheet,
	type: AttackType,
	options: NamedOption[],
): WeaponGroup[] {
	const weapons = unit.weapons.filter((weapon) => weapon.type === type);
	const isOwn = (name: string) =>
		weapons.some((weapon) => weapon.name === name);
	const standard = weapons
		.filter(
			({ used, carried = [] }) =>
				used.some((count) => count > 0) || carried.some((count) => count > 0),
		)
		.map(({ name }) => name);

	// What the models get back, such as the storm bolter of "1 cyclone missile launcher and 1 storm bolter", they
	// don't give up.
	const swaps = options.flatMap((option, index) => {
		const alternatives = option.given.length > 0 ? option.given : [[]];
		return alternatives.flatMap((given) =>
			option.choices.flatMap((choice): Swap | [] => {
				const taken = without(choice, given);
				if (!taken.some(isOwn)) return [];
				return { option, index, gave: without(given, choice), taken };
			}),
		);
	});

	const groups: WeaponGroup[] = standard.map((name) => ({
		type,
		standard: [name],
		choices: [],
	}));
	const findStandard = (names: string[]) =>
		groups.find((group) => group.standard.some((name) => names.includes(name)));
	// Weapons that a choice takes the place of together, such as a bolter and a pistol, share a group.
	for (const { gave } of swaps) {
		const [first = "", ...others] = gave.filter((name) =>
			standard.includes(name),
		);
		for (const name of others) {
			joinGroups(groups, standard, findStandard([first]), findStandard([name]));
		}
	}

	const extras = new Map<number, WeaponGroup>();
	const offering = (names: string[]) =>
		[...groups, ...extras.values()].find(({ choices }) =>
			choices.some((choice) =>
				choice.weapons.some(({ name }) => names.includes(name)),
			),
		);
	for (const { option, index, gave, taken } of swaps) {
		// A choice that replaces what another choice gave, such as a special weapon instead of the rifle that the
		// models took instead of their pistol, joins it.
		const own = [...new Set(gave.filter(isOwn))];
		const group =
			(own.length > 0 && (findStandard(own) ?? offering(own))) ||
			getExtra(extras, index, type, option);
		const isStandard =
			gave.every(isOwn) &&
			own.length === group.standard.length &&
			own.every((name) => group.standard.includes(name));
		const others = [...new Set(taken.filter((name) => !isOwn(name)))];
		addChoice(group, {
			weapons: countNames(taken.filter(isOwn)),
			...(option.takers && { takers: option.takers }),
			...(gave.length > 0 && !isStandard && { instead: [...new Set(gave)] }),
			...(others.length > 0 && { with: others }),
		});
	}

	// Weapons that nothing understood offers are probably what some models have.
	const offered = new Set(
		[...groups, ...extras.values()].flatMap(({ choices }) =>
			choices.flatMap((choice) => choice.weapons.map(({ name }) => name)),
		),
	);
	const left = weapons
		.filter(({ name }) => !standard.includes(name) && !offered.has(name))
		.map(({ name }) => ({ type, standard: [name], choices: [] }));
	const order = weapons.map(({ name }) => name);
	const place = ({ standard: [first = ""] }: WeaponGroup) =>
		order.indexOf(first);
	return [
		...[...groups, ...left].sort((a, b) => place(a) - place(b)),
		...extras.values(),
	];
}

/** Puts two groups together, in the place of the first of them, with their weapons in the order of the datasheet. */
function joinGroups(
	groups: WeaponGroup[],
	order: string[],
	group?: WeaponGroup,
	other?: WeaponGroup,
) {
	if (!group || !other || group === other) return;
	const [kept, removed] =
		groups.indexOf(group) < groups.indexOf(other)
			? [group, other]
			: [other, group];
	kept.standard = order.filter(
		(name) => kept.standard.includes(name) || removed.standard.includes(name),
	);
	groups.splice(groups.indexOf(removed), 1);
}

/** The group of an option's choices that give weapons besides the models' own, or in place of the other type's. */
function getExtra(
	extras: Map<number, WeaponGroup>,
	index: number,
	type: AttackType,
	option: NamedOption,
): WeaponGroup {
	const found = extras.get(index);
	if (found) return found;
	const group: WeaponGroup = {
		type,
		standard: [],
		choices: [],
		...(option.picks > 1 && { picks: option.picks }),
	};
	extras.set(index, group);
	return group;
}

/**
 * Adds a choice to a group once. Choices that give the same weapons only differ in what else they give, such as
 * a close combat weapon with a flamer or with a meltagun, so only what they all give with them is kept.
 */
function addChoice(group: WeaponGroup, choice: WeaponChoice) {
	const same = group.choices.find(
		(other) =>
			isSame(other.weapons, choice.weapons) &&
			isSame(other.takers, choice.takers) &&
			isSame(other.instead, choice.instead),
	);
	if (!same) {
		group.choices.push(choice);
		return;
	}

	const shared = (same.with ?? []).filter((name) =>
		choice.with?.includes(name),
	);
	if (shared.length > 0) same.with = shared;
	else delete same.with;
}

function isSame(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/** Counts the names of weapons, such as "Lascannon" twice for "2 lascannons", keeping their order. */
function countNames(names: string[]): WeaponChoice["weapons"] {
	const counts = new Map<string, number>();
	for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
	return [...counts].map(([name, count]) => ({ name, count }));
}
