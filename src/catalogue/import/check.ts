import { getArmies } from "../search";
import type { Catalogue, DetailsCatalogue, Unit } from "../types";
import {
	getCurrentDatasheets,
	type ParsedTable,
	TABLES,
	type TableName,
	type Tables,
} from "./tables";
import type { FactionWargear } from "./wargear";

/** Everything that the import reads, and what it makes of it. */
export interface ImportedData {
	tables: Tables;
	/** What the pages of factions describe, such as drones. */
	wargear: FactionWargear[];
	catalogue: Catalogue;
	details: DetailsCatalogue;
}

/** How much data there is, to compare it with what there was before. */
export interface Counts {
	/** How many of everything there are, such as "profiles with an AP". */
	found: Record<string, number>;
	/** How many units lack what nearly every unit has, such as "weapons". */
	lacking: Record<string, number>;
}

/** The part of the units that can start to lack something with an update. New units can come before their points. */
const MOST_LACKING = 0.02;

/** Says what's wrong with a table of the export, which is nothing if the import can read it. */
export function checkTable(
	name: TableName,
	{ columns, rows, rest }: ParsedTable,
): string[] {
	const needed: readonly string[] = TABLES[name];
	const missing = needed.filter((column) => !columns.includes(column));
	if (missing.length === needed.length) return [`${name}.csv isn't a table.`];
	return [
		...missing.map((column) => `${name}.csv has no column "${column}".`),
		...(rest ? [`${name}.csv ends in the middle of a row.`] : []),
		...(rows.length === 0 ? [`${name}.csv has no rows.`] : []),
	];
}

/**
 * Counts what there is in the data, so that it shows if much of it goes missing, whatever the reason: rows that are
 * gone, a page that didn't load, or cells and rules that are written in a way that the import can't read. What it can't
 * read doesn't count, such as a Toughness that isn't a number.
 */
export function countData({
	tables,
	wargear,
	catalogue: { units, detachments, stratagems },
	details,
}: ImportedData): Counts {
	const models = units.flatMap((unit) => unit.models);
	const weapons = units.flatMap((unit) => unit.weapons);
	const profiles = weapons.flatMap((weapon) => weapon.profiles);
	const enhancements = detachments.flatMap((other) => other.enhancements);
	const listed = Object.values(details.units).flatMap((unit) => unit.abilities);
	const isListed = (kind: string) =>
		count(listed, (ability) => ability.kind === kind);
	const lack = (has: (unit: Unit) => unknown) =>
		count(units, (unit) => !has(unit));

	return {
		found: {
			units: units.length,
			"datasheets of Warhammer Legends to leave out":
				tables.Datasheets.length - getCurrentDatasheets(tables).length,
			"units with abilities": count(units, ({ abilities }) => abilities.length),
			"units with wargear": count(units, ({ wargear }) => wargear),
			"units with rules of their army": count(units, (unit) => unit.armyRules),
			"units with dice of their army": count(units, ({ dice }) => dice),
			"units that lead others": count(units, ({ leads }) => leads.length),
			"units that are allies": count(units, ({ allyOf }) => allyOf),
			"units that a detachment has as allies": count(
				units,
				({ allyIn }) => allyIn,
			),
			"models with a Save": count(models, ({ save }) => save < 7),
			"models with an invulnerable save": count(
				models,
				(model) => model.invulnerable,
			),
			"models with Feel No Pain": count(models, (model) => model.feelNoPain),
			"models with a Move": count(models, (model) => model.movement),
			"models with a Leadership": count(models, (model) => model.leadership),
			"models with an Objective Control": count(
				models,
				(model) => model.objectiveControl,
			),
			"models that are characters": count(models, (model) => model.character),
			"ranged weapons": count(weapons, ({ type }) => type === "ranged"),
			"melee weapons": count(weapons, ({ type }) => type === "melee"),
			"weapons that models have from the start": count(weapons, ({ used }) =>
				used.some((share) => share > 0),
			),
			"weapons with a limit": count(weapons, ({ limit }) => limit),
			"weapons that replace others": count(
				weapons,
				({ replaces }) => replaces.length,
			),
			"profiles of weapons": profiles.length,
			"profiles with a range": count(profiles, ({ range }) => range),
			"profiles with a Skill": count(profiles, ({ skill }) => skill),
			"profiles with a Strength": count(profiles, (each) => each.strength > 1),
			"profiles with an AP": count(profiles, ({ ap }) => ap),
			"profiles with weapon abilities": count(
				profiles,
				({ keywords }) => keywords.length,
			),
			"kinds of wargear on the pages of factions": wargear.length,
			detachments: detachments.length,
			"detachments with a rule": count(
				detachments,
				({ abilities }) => abilities.length,
			),
			enhancements: enhancements.length,
			"enhancements with a cost": count(enhancements, ({ cost }) => cost),
			"core stratagems": count(stratagems, ({ detachment }) => !detachment),
			"stratagems of detachments": count(
				stratagems,
				({ detachment }) => detachment,
			),
			"stratagems with a cost": count(stratagems, ({ versions }) =>
				versions.some(({ cp }) => cp),
			),
			"core abilities on datasheets": isListed("core"),
			"faction abilities on datasheets": isListed("faction"),
			"wargear abilities on datasheets": isListed("wargear"),
			"other abilities on datasheets": isListed("datasheet"),
			...Object.fromEntries(
				[...getArmies(units)].map(([army, size]) => [`units of ${army}`, size]),
			),
		},
		lacking: {
			points: lack(({ points }) => points.some(({ cost }) => cost)),
			keywords: lack(({ keywords }) => keywords.length),
			"faction keywords": lack(
				({ id }) => details.units[id]?.factionKeywords.length,
			),
			Toughness: lack(({ models }) => models.every((each) => each.toughness)),
			Wounds: lack(({ models }) => models.every((each) => each.wounds)),
			weapons: lack(({ weapons }) => weapons.length),
			stratagems: lack(({ stratagems }) => stratagems.length),
		},
	};
}

function count<Item>(items: Item[], has: (item: Item) => unknown): number {
	return items.filter(has).length;
}

/**
 * Says what's missing from the data that there was before. Units and rules come and go with each update of the game, so
 * it's only about more than that.
 */
export function findLosses(
	{ found, lacking }: Counts,
	before: Counts,
): string[] {
	const units = found.units ?? 0;
	return [
		...Object.entries(before.found).flatMap(([name, known]) => {
			const now = found[name] ?? 0;
			return now < getLeast(known)
				? `There are ${now} ${name}, down from ${known}.`
				: [];
		}),
		...Object.entries(before.lacking).flatMap(([name, known]) => {
			const now = lacking[name] ?? units;
			return now > known + units * MOST_LACKING
				? `${now} of ${units} units have no ${name}, up from ${known}.`
				: [];
		}),
	];
}

/** The fewest that there can be after an update. A larger part of what's rare can go at once, but at most half. */
function getLeast(known: number): number {
	return (
		known - Math.max(known / 10, Math.min(2 * Math.sqrt(known), known / 2))
	);
}
