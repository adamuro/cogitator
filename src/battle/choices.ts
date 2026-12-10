import type {
	Amount,
	Unit,
	Weapon,
	WeaponChoice,
	WeaponGroup,
} from "@/catalogue/types";

/** A weapon as the full profile of a unit lists it: on its own, or in a group with the choices that replace it. */
export interface WeaponLine {
	/** Tells apart the lines of a group, even two of the same weapon. */
	key: string;
	weapon: Weapon;
	/**
	 * How it goes with the lines above it: "or" starts another choice, "and" comes with the weapon above it, and "+"
	 * starts a choice that models take besides their weapons.
	 */
	link?: "or" | "and" | "+";
	/** How many each model has, or the choice gives. */
	count: number;
	/** Who has it or can take it, what the models give up for it, and what comes with it. */
	note?: string;
}

type Datasheet = Pick<Unit, "name" | "models" | "weapons">;

/** Puts each weapon of a unit on its own, for when the choices of its wargear options aren't known. */
export function listWeapons({ weapons }: Pick<Unit, "weapons">): WeaponGroup[] {
	return weapons.map(({ type, name }) => ({
		type,
		standard: [name],
		choices: [],
	}));
}

/**
 * Lists the weapons of a group: those that the models have first, and then those of each choice. Who can take a
 * choice is left out if it's the models that have the weapons that it replaces.
 */
export function getWeaponLines(
	group: WeaponGroup,
	unit: Datasheet,
): WeaponLine[] {
	const find = (name: string) =>
		unit.weapons.find(
			(weapon) => weapon.name === name && weapon.type === group.type,
		);
	const standard = group.standard.flatMap((name) => find(name) ?? []);
	const owners = [...new Set(standard.flatMap(getOwners))];
	const names = getModelNames(unit);

	const lines: WeaponLine[] = standard.map((weapon, place) => ({
		key: `standard ${place}`,
		weapon,
		...(place > 0 && { link: "and" }),
		count: getCount(weapon),
		...withNote([formatOwners(getOwners(weapon), names)]),
	}));
	for (const [index, choice] of group.choices.entries()) {
		const first =
			group.standard.length > 0 || (index > 0 && !group.picks) ? "or" : "+";
		for (const [place, { name, count }] of choice.weapons.entries()) {
			const weapon = find(name);
			if (!weapon) continue;
			lines.push({
				key: `choice ${index} ${place}`,
				weapon,
				link: place > 0 ? "and" : first,
				count,
				...(place === 0 &&
					withNote([
						isOwners(choice, owners) ? "" : formatTakers(choice.takers, names),
						choice.instead && `instead of ${listNames(choice.instead)}`,
						choice.with && `with ${listNames(choice.with)}`,
						index === 0 && group.picks ? `up to ${group.picks}` : "",
					])),
			});
		}
	}
	return lines;
}

/**
 * The names of the kinds of models of a unit, without the words at their start that the unit's name starts with too,
 * such as "Sergeant" for the Intercessor Sergeant of an Intercessor Squad. Names with nothing else stay whole.
 */
export function getModelNames({
	name,
	models,
}: Pick<Unit, "name" | "models">): string[] {
	const start = name.toLowerCase().split(" ");
	return models.map((model) => {
		const words = model.name.split(" ");
		let shared = 0;
		while (
			shared < words.length - 1 &&
			words[shared]?.toLowerCase() === start[shared]
		) {
			shared++;
		}
		return words.slice(shared).join(" ");
	});
}

/**
 * Says who can take a choice, such as "Sergeant" or "1 per 5 models in units of 10".
 *
 * @param names The names of the kinds of models of the unit.
 */
export function formatTakers(
	takers: Amount | undefined,
	names: string[],
): string {
	if (!takers) return "";
	const { count, per, model, size } = takers;
	const name = model === undefined ? undefined : names[model];
	const who =
		per && per > 1
			? `${count} per ${per} models`
			: name
				? count === 1
					? name
					: `${count} ${name}`
				: per === 1
					? `${count} per model`
					: `${count} ${count === 1 ? "model" : "models"}`;
	if (!size) return who;

	const { min, max } = size;
	const sizes =
		min === undefined
			? `up to ${max}`
			: max === undefined
				? `${min}+`
				: min === max
					? `${min}`
					: `${min}–${max}`;
	return `${who} in units of ${sizes}`;
}

/** The kinds of models that have a weapon, by their places among the unit's models. */
function getOwners({ used, carried = [] }: Weapon): number[] {
	return used.flatMap((count, model) =>
		count > 0 || (carried[model] ?? 0) > 0 ? model : [],
	);
}

/** Names the kinds of models that have a weapon, unless every kind does. */
function formatOwners(owners: number[], names: string[]): string {
	if (owners.length === 0 || owners.length === names.length) return "";
	return listNames(owners.flatMap((model) => names[model] ?? []));
}

/** Whether only the models that have the weapons of a group can take a choice, as each of them. */
function isOwners({ takers }: WeaponChoice, owners: number[]): boolean {
	return (
		takers?.model !== undefined &&
		takers.count === 1 &&
		(takers.per === undefined || takers.per === 1) &&
		!takers.size &&
		owners.length === 1 &&
		owners[0] === takers.model
	);
}

/** How many of a weapon each model has, such as 2 for a tank with two of the same sponson. */
function getCount({ used, carried = [] }: Weapon): number {
	return Math.round(Math.max(...used, ...carried));
}

function listNames(names: string[]): string {
	const last = names.at(-1) ?? "";
	return names.length > 1
		? `${names.slice(0, -1).join(", ")} and ${last}`
		: last;
}

function withNote(parts: (string | undefined)[]): { note?: string } {
	const note = parts.filter(Boolean).join(" · ");
	return note ? { note } : {};
}
