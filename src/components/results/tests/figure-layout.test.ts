import { describe, expect, it } from "@jest/globals";
import {
	chooseFigureLayout,
	countRowColumns,
	FIGURE_GAP,
	MAIN_GAP,
} from "../figure-layout";

/** The widths of the figures of a result with points, as a desktop browser draws them. */
const FIGURES = [61, 78, 70, 53, 58, 73, 63];
const MAIN = 144;
/** The figures side by side, with the gaps between them. */
const ROW = 456 + 6 * FIGURE_GAP;
/** Four columns: the widest of each two figures, with the gaps between them. */
const ROWS = MAIN + MAIN_GAP + 61 + 78 + 70 + 53 + 3 * FIGURE_GAP;

describe("chooseFigureLayout", () => {
	it("puts the figures in one row where they fit", () => {
		expect(chooseFigureLayout(1000, MAIN, FIGURES)).toBe("row");
		expect(chooseFigureLayout(ROW, MAIN, FIGURES)).toBe("row");
	});

	it("puts them in two rows next to the main figure where one row doesn't fit", () => {
		expect(chooseFigureLayout(ROW - 1, MAIN, FIGURES)).toBe("rows");
		expect(chooseFigureLayout(ROWS, MAIN, FIGURES)).toBe("rows");
	});

	it("puts them in columns where two rows don't fit either", () => {
		expect(chooseFigureLayout(ROWS - 1, MAIN, FIGURES)).toBe("columns");
	});

	it("puts them in columns without a main figure to go next to", () => {
		expect(chooseFigureLayout(ROW, null, FIGURES)).toBe("row");
		expect(chooseFigureLayout(ROW - 1, null, FIGURES)).toBe("columns");
	});

	it("makes room for the wider figure of each column", () => {
		// The second column takes the 90 of the sixth figure.
		const figures = [60, 60, 60, 60, 60, 90, 60];
		const rows = MAIN + MAIN_GAP + 60 + 90 + 60 + 60 + 3 * FIGURE_GAP;
		expect(chooseFigureLayout(rows, MAIN, figures)).toBe("rows");
		expect(chooseFigureLayout(rows - 1, MAIN, figures)).toBe("columns");
	});
});

describe("countRowColumns", () => {
	it("fills the first of two rows, or gives it one more", () => {
		expect(countRowColumns(4)).toBe(2);
		expect(countRowColumns(5)).toBe(3);
		expect(countRowColumns(6)).toBe(3);
		expect(countRowColumns(7)).toBe(4);
	});
});
