// biome-ignore-all lint/performance/noImgElement: Satori draws these pictures, and next/image only works in a browser
import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement, ReactNode } from "react";
import { BLADE } from "@/components/blade";

/** The size of the pictures that links show, which every app takes. */
export const PICTURE_SIZE = { width: 1200, height: 630 };

/** The colours of the app. */
export const BACKGROUND = "#0b0c0e";
export const FOREGROUND = "#f3f4f6";
export const MUTED = "#9aa2af";
export const PRIMARY = "#838eed";

const PADDING_X = 64;
/** How much room a picture has between its edges. */
export const CONTENT_WIDTH = PICTURE_SIZE.width - 2 * PADDING_X;

/**
 * Draws the picture that a link shows.
 * @param card What's on it, or null for a broken link, which gets the picture of the app.
 */
export async function drawPicture(
	card: Promise<ReactElement | null>,
): Promise<ImageResponse> {
	const [drawn, { fonts, fallback }] = await Promise.all([card, loadAssets()]);
	return new ImageResponse(
		drawn ?? <img src={fallback} alt="" {...PICTURE_SIZE} />,
		{ ...PICTURE_SIZE, fonts },
	);
}

/**
 * Satori can't read variable fonts, so the font of the app comes in the weights that the pictures use.
 * next.config.js deploys these files with the server, so the build is told not to look for them, which would deploy
 * the whole project.
 */
async function loadAssets() {
	const read = (path: string) =>
		readFile(join(/* turbopackIgnore: true */ process.cwd(), path));
	const [medium, semibold, expanded, condensed, fallback] = await Promise.all([
		read("src/server/fonts/mona-sans-medium.woff"),
		read("src/server/fonts/mona-sans-semibold.woff"),
		read("src/server/fonts/mona-sans-bold-semi-expanded.woff"),
		read("src/server/fonts/mona-sans-extrabold-condensed.woff"),
		read("src/app/opengraph-image.jpg"),
	]);
	return {
		fonts: [
			{ name: "Mona Sans", data: medium, weight: 500 as const },
			{ name: "Mona Sans", data: semibold, weight: 600 as const },
			{ name: "Mona Sans Expanded", data: expanded, weight: 700 as const },
			{ name: "Mona Sans Condensed", data: condensed, weight: 800 as const },
		],
		fallback: `data:image/jpeg;base64,${fallback.toString("base64")}`,
	};
}

interface CardProps {
	/** What kind of thing the link is to, across from the logo. */
	label: string;
	/** What it's of, each on a line of its own. */
	title: ReactNode;
	titleSize: number;
	/** What goes below that. */
	children: ReactNode;
}

/** What every picture has: the logo and a title in big letters, on the dark background of the app. */
export function Card({ label, title, titleSize, children }: CardProps) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				width: "100%",
				height: "100%",
				padding: `52px ${PADDING_X}px 56px`,
				backgroundColor: BACKGROUND,
				backgroundImage: `radial-gradient(circle at 50% 45%, #17191d, ${BACKGROUND} 75%)`,
				color: FOREGROUND,
				fontFamily: "Mona Sans",
				fontWeight: 500,
			}}
		>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
				}}
			>
				<Logo />
				<div style={{ fontSize: 28, color: MUTED }}>{label}</div>
			</div>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					marginTop: 30,
					fontFamily: "Mona Sans Expanded",
					fontWeight: 700,
					fontSize: titleSize,
					lineHeight: 1.15,
				}}
			>
				{title}
			</div>
			{children}
		</div>
	);
}

/** The size of the name of the app, which makes the logo about 150 by 45 pixels. */
const LOGO_SIZE = 38;

/** The logo at the top of the app, drawn the same way: the name in narrow capitals over a blade as wide as the name. */
function Logo() {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				gap: LOGO_SIZE * 0.14,
			}}
		>
			<div
				style={{
					paddingTop: LOGO_SIZE * 0.04,
					fontFamily: "Mona Sans Condensed",
					fontWeight: 800,
					fontSize: LOGO_SIZE,
					lineHeight: 0.74,
					letterSpacing: LOGO_SIZE * 0.01,
				}}
			>
				COGITATOR
			</div>
			<svg
				viewBox={BLADE.viewBox}
				preserveAspectRatio="none"
				aria-hidden="true"
				width="100%"
				height={LOGO_SIZE * 0.27}
			>
				<path d={BLADE.path} fill={PRIMARY} />
			</svg>
		</div>
	);
}

/** A name on its own line, which ends in "…" if it doesn't fit. */
export function Name({ children }: { children: string }) {
	return (
		<div
			style={{
				display: "block",
				whiteSpace: "nowrap",
				overflow: "hidden",
				textOverflow: "ellipsis",
			}}
		>
			{children}
		</div>
	);
}

/** The size of a title. Long names get smaller, so that most of them fit on their line. */
export function getTitleSize(...lines: string[]): number {
	const longest = Math.max(...lines.map((line) => line.length));
	const fitting = Math.floor(CONTENT_WIDTH / (longest * 0.64));
	return Math.min(56, Math.max(40, fitting));
}
