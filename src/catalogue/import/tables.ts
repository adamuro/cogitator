/** The tables of the export that the import needs, with the columns that it reads. */
export const TABLES = {
	Last_update: ["last_update"],
	Factions: ["id", "name", "link"],
	Source: ["id", "name", "type"],
	Datasheets: [
		"id",
		"name",
		"faction_id",
		"source_id",
		"loadout",
		"damaged_w",
		"damaged_description",
	],
	Datasheets_models: [
		"datasheet_id",
		"name",
		"M",
		"T",
		"Sv",
		"inv_sv",
		"inv_sv_descr",
		"W",
		"Ld",
		"OC",
	],
	Datasheets_models_cost: ["datasheet_id", "description", "cost"],
	Datasheets_unit_composition: ["datasheet_id", "description"],
	Datasheets_wargear: [
		"datasheet_id",
		"name",
		"description",
		"range",
		"type",
		"A",
		"BS_WS",
		"S",
		"AP",
		"D",
	],
	Datasheets_options: ["datasheet_id", "button", "description"],
	Datasheets_abilities: [
		"datasheet_id",
		"ability_id",
		"name",
		"description",
		"type",
		"parameter",
	],
	Datasheets_keywords: [
		"datasheet_id",
		"keyword",
		"model",
		"is_faction_keyword",
	],
	Datasheets_leader: ["leader_id", "attached_id"],
	Abilities: ["id", "name", "faction_id", "description"],
	Detachments: ["id", "name", "faction_id", "type"],
	Detachment_abilities: ["name", "description", "detachment_id"],
	Enhancements: [
		"id",
		"name",
		"cost",
		"detachment_id",
		"upgrade",
		"description",
	],
	Stratagems: [
		"id",
		"name",
		"type",
		"cp_cost",
		"turn",
		"phase",
		"detachment_id",
		"description",
	],
	Datasheets_stratagems: ["datasheet_id", "stratagem_id"],
} as const;

export type TableName = keyof typeof TABLES;

/** A row of a table, whose cells are all there once the export has been checked for the columns above. */
export type Row<Name extends TableName> = {
	[Column in (typeof TABLES)[Name][number]]?: string;
};
export type Tables = { [Name in TableName]: Row<Name>[] };

export interface ParsedTable {
	columns: string[];
	rows: Record<string, string>[];
	/** What there is of a row at the end that isn't complete, because the file was cut off. */
	rest: string;
}

/** Reads a table whose columns end with "|". Cells can span several lines. */
export function parseTable(text: string): ParsedTable {
	const [header = "", ...lines] = text
		.replace(/^\uFEFF/, "")
		.replace(/\r/g, "")
		.split("\n");
	const columns = header.split("|").slice(0, -1);

	const rows: ParsedTable["rows"] = [];
	let record = "";
	for (const line of lines) {
		record = record ? `${record}\n${line}` : line;
		const cells = record.split("|");
		if (cells.length <= columns.length) continue;

		rows.push(
			Object.fromEntries(
				columns.map((column, index) => [column, cells[index]?.trim() ?? ""]),
			),
		);
		record = "";
	}
	return { columns, rows, rest: record };
}

/** The datasheets of the regular game, without those of Warhammer Legends. */
export function getCurrentDatasheets({
	Datasheets,
	Source,
}: Tables): Row<"Datasheets">[] {
	const legends = new Set(
		Source.filter(({ name }) => name?.includes("Legends")).map(
			({ id }) => id ?? "",
		),
	);
	return Datasheets.filter(({ source_id }) => !legends.has(source_id ?? ""));
}

/** Collects the rows that belong to the same datasheet. */
export function groupBy<
	Column extends string,
	Grouped extends { [Key in Column]?: string },
>(rows: Grouped[], column: Column): Map<string, Grouped[]> {
	const groups = new Map<string, Grouped[]>();
	for (const row of rows) {
		const key = row[column] ?? "";
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}
	return groups;
}
