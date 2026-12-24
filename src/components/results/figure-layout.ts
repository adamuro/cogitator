/** How the figures of a result are laid out. */
export type FigureLayout =
	/** All in one row, with the main figure in front of them or, where there's no room, above them. */
	| "row"
	/** In two rows next to the main figure. */
	| "rows"
	/** In columns under the main figure, like on phones. */
	| "columns";

/** The room between two figures, in pixels. */
export const FIGURE_GAP = 32;
/** The room after the main figure, in pixels. */
export const MAIN_GAP = 40;

/**
 * The layout that has room for figures this wide in a card this wide: one row if they fit in it, or else two rows next
 * to the main figure, or else columns. Figures in two rows fill the first row, or have one more there.
 */
export function chooseFigureLayout(
	width: number,
	main: number | null,
	figures: number[],
): FigureLayout {
	if (addUp(figures) <= width) return "row";
	if (main === null) return "columns";
	const columns = countRowColumns(figures.length);
	const widths = Array.from({ length: columns }, (_, column) =>
		Math.max(figures[column] ?? 0, figures[column + columns] ?? 0),
	);
	return main + MAIN_GAP + addUp(widths) <= width ? "rows" : "columns";
}

/** How many columns figures take in two rows. */
export function countRowColumns(count: number) {
	return Math.ceil(count / 2);
}

/** How wide figures are side by side. */
function addUp(widths: number[]) {
	const gaps = FIGURE_GAP * Math.max(0, widths.length - 1);
	return widths.reduce((sum, width) => sum + width, gaps);
}
