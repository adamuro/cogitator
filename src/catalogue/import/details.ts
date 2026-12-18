import type {
	DatasheetDetails,
	DetailsCatalogue,
	ListedAbility,
	Unit,
} from "../types";
import { groupBy, type Tables } from "./tables";
import { toPlainText, toTitleCase } from "./text";

/** Abilities of these types are shared or come with wargear. The others, such as "Special", are the datasheet's. */
const KINDS: Record<string, ListedAbility["kind"]> = {
	Core: "core",
	Faction: "faction",
	Wargear: "wargear",
	"Wargear profile": "wargear",
};

/**
 * Reads what the full profiles of units show besides what the app uses: the names of every ability, such as "Deep
 * Strike" or "Oath of Moment", and the faction keywords. Abilities keep the order of the datasheet, and the rule for a
 * damaged model comes after them. The text of the rules belongs to Games Workshop, so it's left out, and the app only
 * describes what it uses of them in its own words.
 */
export function importDetails(
	tables: Tables,
	datasheets: Pick<Unit, "id">[],
): DetailsCatalogue {
	const shared = new Map(tables.Abilities.map((row) => [row.id ?? "", row]));
	const rows = new Map(tables.Datasheets.map((row) => [row.id ?? "", row]));
	const abilities = groupBy(tables.Datasheets_abilities, "datasheet_id");
	const keywords = groupBy(tables.Datasheets_keywords, "datasheet_id");

	const units = datasheets.map(({ id }): [string, DatasheetDetails] => {
		const listed = (abilities.get(id) ?? []).flatMap(
			(row): ListedAbility | [] => {
				const base = shared.get(row.ability_id ?? "");
				const name = toTitleCase(toPlainText(row.name || base?.name || ""));
				if (!name) return [];

				const parameter = toPlainText(row.parameter ?? "");
				return {
					name: parameter ? `${name} ${parameter}` : name,
					kind: KINDS[row.type ?? ""] ?? "datasheet",
				};
			},
		);

		const datasheet = rows.get(id);
		const wounds = toPlainText(datasheet?.damaged_w ?? "");
		if (wounds && datasheet?.damaged_description) {
			listed.push({
				name: `Damaged: ${wounds} wounds remaining`,
				kind: "datasheet",
			});
		}

		const factionKeywords = (keywords.get(id) ?? []).flatMap((row) =>
			row.is_faction_keyword === "true" && row.keyword
				? toPlainText(row.keyword).toUpperCase()
				: [],
		);
		return [
			id,
			{
				abilities: listed,
				factionKeywords: [...new Set(factionKeywords)],
			},
		];
	});

	return {
		updated: tables.Last_update[0]?.last_update?.split(" ")[0] ?? "",
		units: Object.fromEntries(units),
	};
}
