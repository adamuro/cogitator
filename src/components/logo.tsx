import { getImageProps } from "next/image";
import logo from "./logo.png";
import mark from "./mark.png";

/** Where the name of the app has room next to the buttons, the same as where the header has room for them. */
const WIDE = "(min-width: 48rem)";

/**
 * The name of the app in rusty iron, over a red blade. Smaller screens show its mark instead, the skull in a cog of
 * its icon. The browser only loads the one that it shows.
 */
export function Logo() {
	const common = { alt: "Cogitator", priority: true };
	const { props: name } = getImageProps({
		...common,
		src: logo,
		sizes: "7rem",
	});
	const { props: icon } = getImageProps({
		...common,
		src: mark,
		sizes: "2.25rem",
	});

	return (
		<picture>
			<source
				media={WIDE}
				srcSet={name.srcSet}
				sizes={name.sizes}
				width={name.width}
				height={name.height}
			/>
			{/* biome-ignore lint/a11y/useAltText: the alt text comes with the props */}
			<img {...icon} className="h-9 w-auto" />
		</picture>
	);
}
