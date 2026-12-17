import type { MetadataRoute } from "next";
import { SITE_BACKGROUND, SITE_DESCRIPTION } from "@/lib/site";

/** What a phone or computer needs to install the app, which then opens in a window of its own. */
export default function manifest(): MetadataRoute.Manifest {
	return {
		id: "/",
		name: "Cogitator",
		short_name: "Cogitator",
		description: SITE_DESCRIPTION,
		start_url: "/",
		scope: "/",
		display: "standalone",
		background_color: SITE_BACKGROUND,
		theme_color: SITE_BACKGROUND,
		icons: [
			// The mark on a dark disc, for computers, and filling a dark square, for phones that cut icons to a shape.
			...[192, 512].flatMap((size) => [
				{
					src: `/icons/icon-${size}.png`,
					sizes: `${size}x${size}`,
					type: "image/png",
					purpose: "any" as const,
				},
				{
					src: `/icons/maskable-${size}.png`,
					sizes: `${size}x${size}`,
					type: "image/png",
					purpose: "maskable" as const,
				},
			]),
		],
	};
}
