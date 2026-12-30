import { encode } from "uqr";

/** How many dots of white there have to be around a code, for a camera to tell it from the rest of the screen. */
const MARGIN = 4;

export interface QrDrawing {
	/** How many dots wide and high it is, with the white around it. */
	size: number;
	/** The dark dots as the path of an SVG, each as wide and high as 1. */
	path: string;
}

/**
 * Draws a text as a QR code. It has no more dots than the text takes, so that they're as large as they can be. More of
 * them would only make up for a code that's dirty or torn, which one on a screen isn't.
 */
export function drawQrCode(text: string): QrDrawing {
	const { size, data } = encode(text, {
		ecc: "L",
		boostEcc: true,
		border: MARGIN,
	});
	// Dots next to each other in a row are one bar, which keeps the path short.
	const bars = data.flatMap((row, y) => {
		const dots = row.map((isDark) => (isDark ? "#" : " ")).join("");
		return [...dots.matchAll(/#+/g)].map(
			({ index, 0: { length } }) => `M${index} ${y}h${length}v1h-${length}z`,
		);
	});
	return { size, path: bars.join("") };
}
