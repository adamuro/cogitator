import type { Catalogue, Detachment, Unit } from "../types";
import { importAbilities } from "./abilities";
import { grantAllyKeywords, importAllyRules, limitAllies } from "./allies";
import { getArmies, shareWithChapters } from "./armies";
import { addArmyRules, importArmyRules } from "./army-rules";
import { mergeCopies } from "./copies";
import { importDetachments } from "./detachments";
import { importModels } from "./models";
import { getWeaponNames } from "./named-weapons";
import { importPoints } from "./points";
import { importStratagems, linkHelped } from "./stratagems";
import { getCurrentDatasheets, groupBy, type Row, type Tables } from "./tables";
import { toPlainText } from "./text";
import { findUncountedAbilities, findUncountedRules } from "./uncounted";
import {
	type FactionWargear,
	getAbilityNames,
	getDescribedNames,
	importCarriedWargear,
	importWargear,
} from "./wargear";
import { importWeapons } from "./weapons";

/**
 * Combines the tables of a Wahapedia export into a list of units and the stratagems they can use.
 *
 * @param factionWargear Wargear that the pages of factions describe, such as drones, which the export leaves out.
 */
export function buildCatalogue(
	tables: Tables,
	factionWargear: FactionWargear[] = [],
): Catalogue {
	const factions = new Map(
		tables.Factions.map((row) => [row.id ?? "", toPlainText(row.name ?? "")]),
	);
	const sources = new Map(tables.Source.map((row) => [row.id ?? "", row]));
	const abilityNames = getAbilityNames(tables.Abilities);
	const dice = getDice(tables.Abilities, tables.Datasheets_abilities);
	const armyRules = importArmyRules(
		tables.Abilities,
		tables.Datasheets_abilities,
		tables.Detachment_abilities,
	);
	const weaponNames = getWeaponNames(tables.Datasheets_wargear);
	const ownDetachments = importDetachments(
		tables.Detachments,
		factions,
		tables.Detachment_abilities,
		tables.Enhancements,
		armyRules.map(({ rule }) => rule),
		weaponNames,
	);
	const allyRules = importAllyRules(
		tables.Abilities,
		tables.Detachment_abilities,
		ownDetachments,
		factions,
	);
	const readDetachments = grantAllyKeywords(ownDetachments, allyRules);
	const datasheets = getCurrentDatasheets(tables);
	const stratagems = importStratagems(tables.Stratagems, readDetachments, {
		keywords: [
			...new Set(
				[
					...datasheets.map(({ name }) => name),
					...tables.Datasheets_keywords.map(({ keyword }) => keyword),
				].map((name = "") => toPlainText(name).toUpperCase()),
			),
		],
		weapons: weaponNames,
	});
	const detachments = readDetachments.map((detachment): Detachment => {
		const uncounted = findUncountedRules(detachment, stratagems, tables);
		return uncounted.length > 0 ? { ...detachment, uncounted } : detachment;
	});
	// Core stratagems say themselves which units they're for, custom ones included.
	const linked = [
		...stratagems.filter(({ detachment }) => detachment),
		...detachments.flatMap(({ id: detachment, uncounted = [] }) =>
			uncounted.flatMap(({ stratagem: id }) => (id ? { id, detachment } : [])),
		),
	];
	const stratagemIds = new Set(linked.map(({ id }) => id));

	const models = groupBy(tables.Datasheets_models, "datasheet_id");
	const composition = groupBy(
		tables.Datasheets_unit_composition,
		"datasheet_id",
	);
	const wargear = groupBy(tables.Datasheets_wargear, "datasheet_id");
	const options = groupBy(tables.Datasheets_options, "datasheet_id");
	const abilities = groupBy(tables.Datasheets_abilities, "datasheet_id");
	const keywords = groupBy(tables.Datasheets_keywords, "datasheet_id");
	const points = groupBy(tables.Datasheets_models_cost, "datasheet_id");
	const leads = groupBy(tables.Datasheets_leader, "leader_id");
	const links = groupBy(tables.Datasheets_stratagems, "datasheet_id");

	// Datasheets of Warhammer Legends are left out: they're no longer part of the regular game.
	const units = datasheets.flatMap((row): Unit | [] => {
		const id = row.id ?? "";
		const source = sources.get(row.source_id ?? "");
		const unitKeywords = keywords.get(id) ?? [];
		const unitAbilities = abilities.get(id) ?? [];
		// What changes once a model is damaged has a column of its own, but it's a rule like the others.
		const rules = row.damaged_description
			? [
					...unitAbilities,
					{
						type: "Datasheet",
						name: "Damaged",
						description: row.damaged_description,
					},
				]
			: unitAbilities;

		const unitModels = importModels(
			composition.get(id) ?? [],
			models.get(id) ?? [],
			unitKeywords,
		).map((model) => ({
			...model,
			...getFeelNoPain(unitAbilities, abilityNames),
		}));
		if (unitModels.length === 0) return [];

		const unitKeywordNames = [
			...new Set(
				unitKeywords.flatMap(({ keyword }) =>
					keyword ? toPlainText(keyword).toUpperCase() : [],
				),
			),
		];
		const weapons = importWeapons(
			wargear.get(id) ?? [],
			options.get(id) ?? [],
			row.loadout ?? "",
			unitModels,
			unitKeywordNames,
		);
		const extra = importWargear(
			options.get(id) ?? [],
			unitModels,
			factionWargear.filter(({ faction }) => faction === row.faction_id),
			getDescribedNames(wargear.get(id) ?? [], unitAbilities, abilityNames),
		);

		const read = importAbilities(
			rules,
			abilityNames,
			{
				loadout: toPlainText(row.loadout ?? ""),
				weapons,
				models: unitModels,
				keywords: unitKeywordNames,
			},
			weaponNames,
		);
		// Wargear that only changes the models that have it comes before drones and the like.
		const unitWargear = [
			...importCarriedWargear(
				read.carried,
				options.get(id) ?? [],
				row.loadout ?? "",
				unitModels,
				weapons,
			),
			...extra.wargear,
		];

		// Those that inflict mortal wounds go last, so that the others keep their places.
		const own = [...read.abilities, ...read.mortalWounds];
		const uncounted = findUncountedAbilities(
			rules,
			abilityNames,
			[...own, ...unitWargear].map(({ name }) => name),
			unitKeywordNames,
		);

		const list = factions.get(row.faction_id ?? "") ?? "";
		const faction = getFaction(list, source);

		return {
			id,
			name: toPlainText(row.name ?? ""),
			faction,
			...getArmies(faction, list, [...factions.values()]),
			points: importPoints(points.get(id) ?? []),
			keywords: unitKeywordNames,
			models: unitModels,
			// Weapons that come with wargear go last, so that the others keep their places.
			weapons: [...weapons, ...extra.weapons],
			abilities: own,
			...(unitWargear.length > 0 && { wargear: unitWargear }),
			leads: (leads.get(id) ?? []).flatMap((lead) => lead.attached_id ?? []),
			stratagems: (links.get(id) ?? []).flatMap(({ stratagem_id = "" }) =>
				stratagemIds.has(stratagem_id) ? stratagem_id : [],
			),
			...dice(unitAbilities, row.faction_id ?? ""),
			...(uncounted.length > 0 && { uncounted }),
		};
	});

	const getFactionKeywords = ({ id }: Unit) =>
		(keywords.get(id) ?? [])
			.filter((row) => row.is_faction_keyword === "true")
			.flatMap(({ keyword }) => keyword ?? []);

	const updated = tables.Last_update[0]?.last_update?.split(" ")[0] ?? "";
	const merged = linkHelped(
		limitAllies(
			mergeCopies(units),
			detachments,
			allyRules,
			linked,
			tables.Stratagems,
		),
		detachments,
		stratagems,
		tables.Stratagems,
	);
	return {
		updated,
		units: addArmyRules(
			shareWithChapters(merged, getFactionKeywords),
			armyRules,
			tables.Datasheets_abilities,
		)
			// In the same order for every unit, so that the lists of an army repeat, which makes the file smaller to send.
			.map((unit) => ({ ...unit, stratagems: [...unit.stratagems].sort() }))
			.sort((a, b) => a.name.localeCompare(b.name)),
		detachments: detachments.sort((a, b) => a.name.localeCompare(b.name)),
		stratagems,
	};
}

/** Books such as "Blood Angels" are more specific than the faction they belong to. */
function getFaction(faction: string, source?: Row<"Source">): string {
	const isCodex = ["App", "Faction Pack"].includes(source?.type ?? "");
	const name = isCodex ? source?.name?.replace(/ \(.*\)$/, "") : faction;
	return toPlainText(name || faction);
}

/**
 * Finds the dice that an army keeps to use instead of rolling, like the Miracle dice of Acts of Faith. Units get
 * them from such an ability, or from their army if no unit has the ability, like the Fate dice of the Aeldari.
 */
function getDice(
	abilities: Row<"Abilities">[],
	links: Row<"Datasheets_abilities">[],
) {
	const pools = new Map<string, Row<"Abilities"> & { dice: string }>();
	for (const row of abilities) {
		const text = toPlainText(row.description ?? "");
		const name = /substitute that dice roll/i.test(text)
			? text.match(/your (\w+) dice pool/i)?.[1]
			: undefined;
		if (row.id && name) pools.set(row.id, { ...row, dice: `${name} dice` });
	}

	const linked = new Set(links.map(({ ability_id }) => ability_id));
	const armies = new Map(
		[...pools.values()]
			.filter(({ id }) => !linked.has(id))
			.map(({ faction_id, dice }) => [faction_id ?? "", dice]),
	);

	return (
		unitAbilities: Row<"Datasheets_abilities">[],
		faction: string,
	): { dice?: string } => {
		const dice =
			unitAbilities
				.map(({ ability_id }) => pools.get(ability_id ?? "")?.dice)
				.find(Boolean) ?? armies.get(faction);
		return dice ? { dice } : {};
	};
}

/** Feel No Pain is a core ability, but belongs with the other characteristics. */
function getFeelNoPain(
	abilities: Row<"Datasheets_abilities">[],
	names: Map<string, string>,
) {
	const ability = abilities.find(
		(row) =>
			row.type === "Core" &&
			(names.get(row.ability_id ?? "") ?? row.name) === "Feel No Pain",
	);
	const feelNoPain = Number.parseInt(ability?.parameter ?? "", 10);
	return feelNoPain ? { feelNoPain } : {};
}
