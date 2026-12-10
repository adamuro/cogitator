import type {
	AbilityText,
	DatasheetDetails,
	DetailsCatalogue,
	Unit,
} from "../types";
import { groupWeapons } from "./choices";
import { groupBy, type Tables } from "./tables";
import { toPlainText, toRulesText, toTitleCase } from "./text";

/** Abilities of these types are shared or come with wargear. The others, such as "Special", are the datasheet's. */
const KINDS: Record<string, AbilityText["kind"]> = {
	Core: "core",
	Faction: "faction",
	Wargear: "wargear",
	"Wargear profile": "wargear",
};

/**
 * Reads what the full profiles of units show besides what the app uses: every ability with its rules, such as
 * "Deep Strike" or "Oath of Moment", the faction keywords, and the weapons with the choices that the wargear options
 * give. Abilities keep the order of the datasheet, and the rule for a damaged model comes after them. Rules that many
 * datasheets share are kept once.
 */
export function importDetails(
	tables: Tables,
	datasheets: Pick<Unit, "id" | "models" | "weapons" | "wargear">[],
): DetailsCatalogue {
	const shared = new Map(tables.Abilities.map((row) => [row.id ?? "", row]));
	const rows = new Map(tables.Datasheets.map((row) => [row.id ?? "", row]));
	const abilities = groupBy(tables.Datasheets_abilities, "datasheet_id");
	const keywords = groupBy(tables.Datasheets_keywords, "datasheet_id");
	const options = groupBy(tables.Datasheets_options, "datasheet_id");
	const rules: Record<string, string> = {};

	const units = datasheets.map((unit): [string, DatasheetDetails] => {
		const { id } = unit;
		const read = (abilities.get(id) ?? []).flatMap((row): AbilityText | [] => {
			const id = row.ability_id ?? "";
			const base = shared.get(id);
			const name = toTitleCase(toPlainText(row.name || base?.name || ""));
			if (!name) return [];

			const parameter = toPlainText(row.parameter ?? "");
			const ability = {
				name: parameter ? `${name} ${parameter}` : name,
				kind: KINDS[row.type ?? ""] ?? "datasheet",
			};
			if (row.description || !base) {
				return { ...ability, text: toRulesText(row.description ?? "") };
			}
			rules[id] ??= toRulesText(base.description ?? "");
			return { ...ability, rules: id };
		});

		const datasheet = rows.get(id);
		const wounds = toPlainText(datasheet?.damaged_w ?? "");
		const damaged = toRulesText(datasheet?.damaged_description ?? "");
		if (wounds && damaged) {
			read.push({
				name: `Damaged: ${wounds} wounds remaining`,
				kind: "datasheet",
				text: damaged,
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
				abilities: read,
				factionKeywords: [...new Set(factionKeywords)],
				weapons: groupWeapons(unit, options.get(id) ?? []),
			},
		];
	});

	return {
		updated: tables.Last_update[0]?.last_update?.split(" ")[0] ?? "",
		units: Object.fromEntries(units),
		rules,
	};
}
