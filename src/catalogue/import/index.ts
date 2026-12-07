import type { Catalogue, Unit } from "../types";
import { importAbilities, readAbility } from "./abilities";
import { getArmies, shareWithChapters } from "./armies";
import { mergeCopies } from "./copies";
import { importModels } from "./models";
import { importPoints } from "./points";
import { importDetachments, importStratagems } from "./stratagems";
import { type Row, type Tables, groupBy } from "./tables";
import { toPlainText } from "./text";
import { importWeapons } from "./weapons";

/** Combines the tables of a Wahapedia export into a list of units and the stratagems they can use. */
export function buildCatalogue(tables: Tables): Catalogue {
	const factions = new Map(
		tables.Factions.map((row) => [row.id ?? "", toPlainText(row.name ?? "")]),
	);
	const sources = new Map(tables.Source.map((row) => [row.id ?? "", row]));
	const abilityNames = new Map(
		tables.Abilities.map((row) => [row.id ?? "", row.name ?? ""]),
	);
	const detachments = importDetachments(tables.Detachments, factions);
	const stratagems = importStratagems(tables.Stratagems, detachments);
	const stratagemIds = new Set(stratagems.map(({ id }) => id));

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

	const units = tables.Datasheets.flatMap((row): Unit | [] => {
		const id = row.id ?? "";
		const source = sources.get(row.source_id ?? "");
		const unitKeywords = keywords.get(id) ?? [];
		const unitAbilities = abilities.get(id) ?? [];

		const unitModels = importModels(
			composition.get(id) ?? [],
			models.get(id) ?? [],
			unitKeywords,
		).map((model) => ({
			...model,
			...getFeelNoPain(unitAbilities, abilityNames),
		}));
		if (unitModels.length === 0) return [];

		const weapons = importWeapons(
			wargear.get(id) ?? [],
			options.get(id) ?? [],
			row.loadout ?? "",
			unitModels,
		);

		const list = factions.get(row.faction_id ?? "") ?? "";
		const faction = getFaction(list, source);

		return {
			id,
			name: toPlainText(row.name ?? ""),
			faction,
			...getArmies(faction, list, [...factions.values()]),
			points: importPoints(points.get(id) ?? []),
			...(source?.name?.includes("Legends") && { legends: true }),
			keywords: [
				...new Set(
					unitKeywords.flatMap(({ keyword }) =>
						keyword ? toPlainText(keyword).toUpperCase() : [],
					),
				),
			],
			models: unitModels,
			weapons,
			abilities: [
				...importAbilities(unitAbilities, abilityNames, {
					loadout: toPlainText(row.loadout ?? ""),
					weapons: weapons.map(({ name }) => name),
					models: unitModels.reduce((sum, { maxCount }) => sum + maxCount, 0),
				}),
				...readAbility("Damaged", toPlainText(row.damaged_description ?? "")),
			],
			leads: (leads.get(id) ?? []).flatMap((lead) => lead.attached_id ?? []),
			stratagems: (links.get(id) ?? []).flatMap(({ stratagem_id = "" }) =>
				stratagemIds.has(stratagem_id) ? stratagem_id : [],
			),
		};
	});

	const getFactionKeywords = ({ id }: Unit) =>
		(keywords.get(id) ?? [])
			.filter((row) => row.is_faction_keyword === "true")
			.flatMap(({ keyword }) => keyword ?? []);

	const updated = tables.Last_update[0]?.last_update?.split(" ")[0] ?? "";
	return {
		updated,
		units: shareWithChapters(mergeCopies(units), getFactionKeywords).sort(
			(a, b) => a.name.localeCompare(b.name),
		),
		detachments: detachments.sort((a, b) => a.name.localeCompare(b.name)),
		stratagems,
	};
}

/** Books such as "Blood Angels" are more specific than the faction they belong to. */
function getFaction(faction: string, source?: Row): string {
	const isCodex = ["App", "Faction Pack"].includes(source?.type ?? "");
	const name = isCodex ? source?.name?.replace(/ \(.*\)$/, "") : faction;
	return toPlainText(name || faction);
}

/** Feel No Pain is a core ability, but belongs with the other characteristics. */
function getFeelNoPain(abilities: Row[], names: Map<string, string>) {
	const ability = abilities.find(
		(row) =>
			row.type === "Core" &&
			(names.get(row.ability_id ?? "") ?? row.name) === "Feel No Pain",
	);
	const feelNoPain = Number.parseInt(ability?.parameter ?? "");
	return feelNoPain ? { feelNoPain } : {};
}
