import {
	arrangeUnits,
	type ListPreview,
	type PreviewLine,
	previewList,
} from "@/lists/preview";
import {
	Card,
	CONTENT_WIDTH,
	drawPicture,
	getTitleSize,
	MUTED,
	Name,
	PICTURE_SIZE,
} from "@/server/link-picture";
import { openSharedList } from "@/server/shared-list";

export const alt = "The army list: its name, its army and its units";
export const size = PICTURE_SIZE;
export const contentType = "image/png";
/** See the page. */
export const maxDuration = 10;

const COLUMN_GAP = 56;
/** The sizes of the units and the room between them: big ones for few units with short names, and small ones. */
const BIG = { fontSize: 34, gap: 16 };
const SMALL = { fontSize: 29, gap: 9 };
/** With this many lines or fewer, big ones fit below each other. */
const FEW_LINES = 5;

/** The picture that a link to a list shows: what it's called, what it's for and which units it has. */
export default async function Image({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	return drawPicture(
		openSharedList(code).then(
			(shared) =>
				shared && (
					<ListCard
						name={shared.name || "Army list"}
						preview={previewList(shared.list)}
					/>
				),
		),
	);
}

interface ListCardProps {
	name: string;
	preview: ListPreview;
}

function ListCard({ name, preview: { about, units } }: ListCardProps) {
	const columns = arrangeUnits(units);
	const width =
		(CONTENT_WIDTH - (columns.length - 1) * COLUMN_GAP) / columns.length;
	const { fontSize, gap } = isBig(columns, width) ? BIG : SMALL;

	return (
		<Card
			label="Army list"
			title={<Name>{name}</Name>}
			titleSize={getTitleSize(name)}
		>
			<div
				style={{ display: "flex", marginTop: 8, fontSize: 28, color: MUTED }}
			>
				<Name>{about}</Name>
			</div>
			<div
				style={{
					display: "flex",
					gap: COLUMN_GAP,
					marginTop: 40,
					fontSize,
					lineHeight: 1.2,
				}}
			>
				{columns.map((lines, index) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: the picture is only drawn once
						key={index}
						style={{ display: "flex", flexDirection: "column", gap, width }}
					>
						{lines.map((line, index) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the picture is only drawn once
							<Line key={index} {...line} />
						))}
					</div>
				))}
			</div>
		</Card>
	);
}

/** Whether the big letters have room for all lines, about as wide as most names are. */
function isBig(columns: PreviewLine[][], width: number): boolean {
	const longest = Math.max(
		...columns.flat().map(({ text, count }) => text.length + (count ? 3 : 0)),
	);
	return (
		columns.every((lines) => lines.length <= FEW_LINES) &&
		longest * BIG.fontSize * 0.55 <= width
	);
}

function Line({ text, kind, count }: PreviewLine) {
	return (
		<div style={{ display: "flex", ...(kind !== "unit" && { color: MUTED }) }}>
			<Name>{kind === "attached" ? `+ ${text}` : text}</Name>
			{count && (
				<span style={{ flexShrink: 0, marginLeft: 12, color: MUTED }}>
					{`×${count}`}
				</span>
			)}
		</div>
	);
}
