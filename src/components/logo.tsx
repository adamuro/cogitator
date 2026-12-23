import Image from "next/image";
import { BLADE } from "./blade";
import mark from "./mark.png";

/**
 * The name of the app in narrow capitals of the page's font, over an indigo blade as wide as the name. Where the
 * header has no room for its buttons and the name, the same as below `md`, it shows the mark of the app's icon instead:
 * an indigo skull in an iron cog. The mark is loaded lazily, so screens that hide it don't load it.
 */
export function Logo() {
	return (
		<>
			<span className="hidden flex-col gap-[0.14em] text-[1.5625rem] select-none md:inline-flex">
				<span className="pt-[0.04em] leading-[0.74] font-extrabold tracking-[0.01em] text-foreground uppercase [font-stretch:75%]">
					Cogitator
				</span>
				{/* Not wider than the name, whatever its own size. */}
				<svg
					viewBox={BLADE.viewBox}
					preserveAspectRatio="none"
					aria-hidden="true"
					className="h-[0.27em] w-0 min-w-full fill-primary"
				>
					<path d={BLADE.path} />
				</svg>
			</span>
			<Image
				src={mark}
				alt="Cogitator"
				sizes="2.25rem"
				fetchPriority="high"
				className="h-9 w-auto md:hidden"
			/>
		</>
	);
}
