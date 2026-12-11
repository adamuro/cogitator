export const TABLES = [
	"Last_update",
	"Factions",
	"Source",
	"Datasheets",
	"Datasheets_models",
	"Datasheets_models_cost",
	"Datasheets_unit_composition",
	"Datasheets_wargear",
	"Datasheets_options",
	"Datasheets_abilities",
	"Datasheets_keywords",
	"Datasheets_leader",
	"Abilities",
	"Detachments",
	"Detachment_abilities",
	"Enhancements",
	"Stratagems",
	"Datasheets_stratagems",
] as const;

type TableName = (typeof TABLES)[number];
export type Row = Record<string, string>;
export type Tables = Record<TableName, Row[]>;

/** Reads a table whose columns end with "|". Cells can span several lines. */
export function parseTable(text: string): Row[] {
	const [header = "", ...lines] = text
		.replace(/^\uFEFF/, "")
		.replace(/\r/g, "")
		.split("\n");
	const columns = header.split("|").slice(0, -1);

	const rows: Row[] = [];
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
	return rows;
}

/** The datasheets of the regular game, without those of Warhammer Legends. */
export function getCurrentDatasheets({ Datasheets, Source }: Tables): Row[] {
	const legends = new Set(
		Source.filter(({ name }) => name?.includes("Legends")).map(
			({ id }) => id ?? "",
		),
	);
	return Datasheets.filter(({ source_id }) => !legends.has(source_id ?? ""));
}

/** Collects the rows that belong to the same datasheet. */
export function groupBy(rows: Row[], column: string): Map<string, Row[]> {
	const groups = new Map<string, Row[]>();
	for (const row of rows) {
		const key = row[column] ?? "";
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}
	return groups;
}
