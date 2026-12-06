"use client";

import {
	type PointerEvent,
	type ReactNode,
	createContext,
	useContext,
	useEffect,
	useState,
} from "react";

/**
 * What a tooltip says, for example ["42%", "exactly 3 models slain"]. The colour is the one of the
 * line that the row belongs to.
 */
export type TooltipRow = [value: string, label: string, color?: string];

interface TooltipContent {
	title?: string;
	rows: TooltipRow[];
}

interface Tooltip extends TooltipContent {
	mark: DOMRect;
}

const TooltipContext = createContext<(tooltip: Tooltip | null) => void>(
	() => {},
);

/** Shows the tooltips of everything inside it. */
export function TooltipProvider({ children }: { children: ReactNode }) {
	const [tooltip, setTooltip] = useState<Tooltip | null>(null);

	useEffect(() => {
		const hide = () => setTooltip(null);
		const options = { capture: true, passive: true };
		addEventListener("scroll", hide, options);
		addEventListener("pointerdown", hide, options);
		return () => {
			removeEventListener("scroll", hide, options);
			removeEventListener("pointerdown", hide, options);
		};
	}, []);

	return (
		<TooltipContext value={setTooltip}>
			{children}
			{tooltip && <TooltipBox {...tooltip} />}
		</TooltipContext>
	);
}

function TooltipBox({ title, rows, mark }: Tooltip) {
	const center = mark.left + mark.width / 2;
	// It stays on the page, no matter how close the mark is to the edge.
	const shift = Math.round((center / window.innerWidth) * 100);

	return (
		<div
			role="tooltip"
			className="pointer-events-none fixed z-50 w-max max-w-72 rounded-md border bg-popover px-3 py-2 text-sm shadow-lg"
			style={{
				left: center,
				top: mark.top - 8,
				transform: `translate(-${shift}%, -100%)`,
			}}
		>
			{title && <p className="mb-1 font-medium">{title}</p>}
			{rows.map(([value, label, color]) => (
				<p key={label} className="flex items-center gap-2">
					{color && (
						<span
							className="h-0.5 w-3 shrink-0 rounded-full"
							style={{ backgroundColor: color }}
						/>
					)}
					<span>
						<strong className="font-semibold">{value}</strong>{" "}
						<span className="text-muted-foreground">{label}</span>
					</span>
				</p>
			))}
		</div>
	);
}

/** Returns a function that gives a mark of a chart its tooltip. */
export function useTooltip() {
	const getTooltip = useTitledTooltip();
	return (...rows: TooltipRow[]) => getTooltip({ rows });
}

/** Returns a function that gives a mark of a chart a tooltip that can have a title. */
export function useTitledTooltip() {
	const show = useContext(TooltipContext);

	return (content: TooltipContent) => {
		const open = ({ currentTarget }: PointerEvent) =>
			show({ ...content, mark: currentTarget.getBoundingClientRect() });
		return {
			onPointerEnter: open,
			onPointerUp: open,
			onPointerLeave: ({ pointerType }: PointerEvent) => {
				// A tap also ends with this event, but then the tooltip should stay.
				if (pointerType === "mouse") show(null);
			},
		};
	};
}
