// biome-ignore-all lint/performance/noImgElement: Satori draws this picture, and next/image only works in a browser
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import {
	type Column,
	formatChance,
	formatMeasure,
	formatNumber,
	getColumns,
} from "@/battle/outcome";
import { type FightPreview, previewFight } from "@/battle/preview";
import { BLADE } from "@/components/blade";
import { formatFixed } from "@/lib/number";
import { openSharedFight } from "@/server/shared-fight";

export const alt =
	"How the fight usually ends: the average result, and how likely each result is";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
/** See the page. */
export const maxDuration = 10;

/** The colours of the app. */
const BACKGROUND = "#0b0c0e";
const FOREGROUND = "#f3f4f6";
const MUTED = "#9aa2af";
const PRIMARY = "#838eed";

const PADDING_X = 64;
const CONTENT_WIDTH = size.width - 2 * PADDING_X;
/** The figures are on the left, and the chart takes the rest. */
const FIGURES_WIDTH = 450;
const CHART_GAP = 64;
const CHART_WIDTH = CONTENT_WIDTH - FIGURES_WIDTH - CHART_GAP;
const LABEL_SIZE = 22;
/** Every how many columns a result can be written under the chart. */
const LABEL_STEPS = [1, 2, 5, 10, 20, 50, 100];

/** The picture that a link to a fight shows: who fights whom, and how the fight usually ends. */
export default async function Image({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	const [opened, { fonts, fallback }] = await Promise.all([
		openSharedFight(code),
		loadAssets(),
	]);
	const preview = opened && previewFight(opened);
	return new ImageResponse(
		preview ? (
			<FightCard preview={preview} />
		) : (
			// A broken link gets the picture of the app.
			<img src={fallback} alt="" width={size.width} height={size.height} />
		),
		{ ...size, fonts },
	);
}

/**
 * Satori can't read variable fonts, so the font of the app comes in the weights that the image uses.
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

interface FightCardProps {
	preview: FightPreview;
}

/** Like the result in the app: the average first, then the figures that matter most, and the chart. */
function FightCard({ preview }: FightCardProps) {
	const { attacker, defender, type, outcome, destroyed, points } = preview;
	const { noun, verb, mean, total, chances } = outcome;
	const average = formatNumber(mean);
	const nameSize = getNameSize(attacker, `vs ${defender}`);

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
				<div style={{ fontSize: 28, color: MUTED }}>{type}</div>
			</div>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					marginTop: 30,
					fontFamily: "Mona Sans Expanded",
					fontWeight: 700,
					fontSize: nameSize,
					lineHeight: 1.15,
				}}
			>
				<Name>{attacker}</Name>
				<div style={{ display: "flex" }}>
					<span
						style={{ flexShrink: 0, marginRight: nameSize * 0.3, color: MUTED }}
					>
						vs
					</span>
					<Name>{defender}</Name>
				</div>
			</div>
			<div
				style={{
					display: "flex",
					flexGrow: 1,
					alignItems: "flex-end",
					marginTop: 36,
				}}
			>
				<div
					style={{
						display: "flex",
						flexDirection: "column",
						width: FIGURES_WIDTH,
					}}
				>
					<div style={{ display: "flex", alignItems: "baseline" }}>
						<span
							style={{
								fontFamily: "Mona Sans Expanded",
								fontWeight: 700,
								fontSize: average.length > 4 ? 96 : 120,
								lineHeight: 0.8,
							}}
						>
							{average}
						</span>
						<Total total={total} size={40} />
					</div>
					<div style={{ marginTop: 14, fontSize: 28, color: MUTED }}>
						{`${formatMeasure(noun, verb)} on average`}
					</div>
					<div style={{ display: "flex", gap: 48, marginTop: 30 }}>
						<Figure label="destroyed" value={formatChance(destroyed)} />
						{points && (
							<Figure
								label="points lost"
								value={points.lost.toFixed(0)}
								total={points.total}
							/>
						)}
					</div>
				</div>
				<Chart columns={getColumns(chances)} />
			</div>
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

/** The name of a unit on its own line, which ends in "…" if the name doesn't fit. */
function Name({ children }: { children: string }) {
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

/** Long names get smaller, so that most of them fit on their line. */
function getNameSize(...lines: string[]): number {
	const longest = Math.max(...lines.map((line) => line.length));
	const fitting = Math.floor(CONTENT_WIDTH / (longest * 0.64));
	return Math.min(56, Math.max(40, fitting));
}

interface FigureProps {
	label: string;
	value: string;
	/** What the value is out of. */
	total?: number;
}

function Figure({ label, value, total }: FigureProps) {
	return (
		<div style={{ display: "flex", flexDirection: "column" }}>
			<div style={{ display: "flex", alignItems: "baseline" }}>
				<span style={{ fontSize: 44, fontWeight: 600 }}>{value}</span>
				{total !== undefined && <Total total={total} size={28} />}
			</div>
			<div style={{ marginTop: 6, fontSize: 24, color: MUTED }}>{label}</div>
		</div>
	);
}

function Total({ total, size }: { total: number; size: number }) {
	return (
		<span
			style={{ marginLeft: 14, fontSize: size, fontWeight: 600, color: MUTED }}
		>
			{`/ ${formatFixed(total)}`}
		</span>
	);
}

/** The chance of each result as a column, scaled so that the likeliest result fills the height. */
function Chart({ columns }: { columns: Column[] }) {
	const highest = Math.max(...columns.map(({ chance }) => chance));
	const step = getLabelStep(columns);

	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				width: CHART_WIDTH,
				height: "100%",
				marginLeft: CHART_GAP,
			}}
		>
			<div style={{ display: "flex", flexGrow: 1 }}>
				{columns.map(({ first, chance }) => (
					<div
						key={first}
						style={{
							display: "flex",
							flexGrow: 1,
							flexBasis: 0,
							alignItems: "flex-end",
							justifyContent: "center",
						}}
					>
						<div
							style={{
								width: "60%",
								maxWidth: 64,
								height: `${(chance / highest) * 100}%`,
								borderRadius: "6px 6px 0 0",
								backgroundColor: PRIMARY,
							}}
						/>
					</div>
				))}
			</div>
			<div
				style={{
					display: "flex",
					marginTop: 14,
					fontSize: LABEL_SIZE,
					color: MUTED,
				}}
			>
				{columns.map(({ first }, index) => (
					<div
						key={first}
						style={{
							display: "flex",
							flexGrow: 1,
							flexBasis: 0,
							width: 0,
							justifyContent: "center",
						}}
					>
						{index % step === 0 ? `${first}` : ""}
					</div>
				))}
			</div>
		</div>
	);
}

/** Every how many columns a result fits under the chart. Ranges are labelled with their first result. */
function getLabelStep(columns: Column[]): number {
	const longest = Math.max(...columns.map(({ first }) => `${first}`.length));
	const width = longest * LABEL_SIZE * 0.6 + 24;
	return (
		LABEL_STEPS.find(
			(step) => (columns.length / step) * width <= CHART_WIDTH,
		) ?? columns.length
	);
}
