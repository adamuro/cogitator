import { describe, expect, test } from "@jest/globals";
import { encode } from "uqr";
import { drawQrCode } from "../qr-code";

const LINK = `https://www.cogitator.pro/list/${"aB3-".repeat(80)}`;

/** Fills the bars of a drawing in, as a browser does. */
function fill({ size, path }: ReturnType<typeof drawQrCode>): boolean[][] {
	const dots = Array.from({ length: size }, () =>
		Array.from({ length: size }, () => false),
	);
	for (const [, x, y, width] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
		for (let dot = 0; dot < Number(width); dot++) {
			const row = dots[Number(y)];
			if (row) row[Number(x) + dot] = true;
		}
	}
	return dots;
}

describe("A QR code", () => {
	test("has a dark dot wherever the code has one", () => {
		const { data } = encode(LINK, { ecc: "L", boostEcc: true, border: 4 });

		expect(fill(drawQrCode(LINK))).toEqual(data);
	});

	test("has four dots of white on every side", () => {
		const { size, path } = drawQrCode(LINK);
		const dots = fill({ size, path });
		const dark = dots.flatMap((row, y) =>
			row.flatMap((isDark, x) => (isDark ? [{ x, y }] : [])),
		);

		for (const places of [dark.map(({ x }) => x), dark.map(({ y }) => y)]) {
			expect(Math.min(...places)).toBe(4);
			expect(Math.max(...places)).toBe(size - 5);
		}
	});

	test("has no more dots than the text takes", () => {
		expect(drawQrCode("https://www.cogitator.pro").size).toBe(25 + 8);
		// Version 13, which holds up to 425 characters.
		expect(LINK).toHaveLength(351);
		expect(drawQrCode(LINK).size).toBe(17 + 4 * 12 + 8);
	});

	test("makes up for some damage if that takes no more dots", () => {
		const text = "https://www.cogitator.pro";
		const { data } = encode(text, { ecc: "M", boostEcc: false, border: 4 });

		expect(fill(drawQrCode(text))).toEqual(data);
	});
});
