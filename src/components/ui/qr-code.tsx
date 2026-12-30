import { useMemo } from "react";
import { drawQrCode } from "@/lib/qr-code";
import { cn } from "@/lib/utils";

interface QrCodeProps {
	text: string;
	/** What it's of, for screen readers. */
	label: string;
	className?: string;
}

/** A QR code. It's dark on white in the dark theme too, since not every camera reads it the other way around. */
export function QrCode({ text, label, className }: QrCodeProps) {
	const { size, path } = useMemo(() => drawQrCode(text), [text]);
	return (
		<svg
			viewBox={`0 0 ${size} ${size}`}
			role="img"
			aria-label={label}
			// Dots that aren't a whole number of pixels would get a faint line between them.
			shapeRendering="crispEdges"
			className={cn("rounded-lg bg-white fill-black", className)}
		>
			<path d={path} />
		</svg>
	);
}
