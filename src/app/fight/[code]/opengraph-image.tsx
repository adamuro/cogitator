import {
	type Column,
	formatChance,
	formatMeasure,
	formatNumber,
	getColumns,
} from "@/battle/outcome";
import { type FightPreview, previewFight } from "@/battle/preview";
import { formatFixed } from "@/lib/number";
import {
	Card,
	CONTENT_WIDTH,
	drawPicture,
	getTitleSize,
	MUTED,
	Name,
	PICTURE_SIZE,
	PRIMARY,
} from "@/server/link-picture";
import { openSharedFight } from "@/server/shared-fight";

export const alt =
	"How the fight usually ends: the average result, and how likely each result is";
export const size = PICTURE_SIZE;
export const contentType = "image/png";
/** See the page. */
export const maxDuration = 10;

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
	return drawPicture(
		openSharedFight(code).then((opened) => {
			const preview = opened && previewFight(opened);
			return preview && <FightCard preview={preview} />;
		}),
	);
}

interface FightCardProps {
	preview: FightPreview;
}

/** Like the result in the app: the average first, then the figures that matter most, and the chart. */
function FightCard({ preview }: FightCardProps) {
	const { attacker, defender, type, outcome, destroyed, points } = preview;
	const { noun, verb, mean, total, chances } = outcome;
	const average = formatNumber(mean);
	const nameSize = getTitleSize(attacker, `vs ${defender}`);

	return (
		<Card
			label={type}
			title={
				// Satori would put what's in a fragment side by side.
				<div style={{ display: "flex", flexDirection: "column" }}>
					<Name>{attacker}</Name>
					<div style={{ display: "flex" }}>
						<span
							style={{
								flexShrink: 0,
								marginRight: nameSize * 0.3,
								color: MUTED,
							}}
						>
							vs
						</span>
						<Name>{defender}</Name>
					</div>
				</div>
			}
			titleSize={nameSize}
		>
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
		</Card>
	);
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
