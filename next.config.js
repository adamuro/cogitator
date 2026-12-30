/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import "./src/env.js";

const PREVIEW_FILES = [
	"./public/units.json",
	"./src/server/fonts/*.woff",
	"./src/app/opengraph-image.jpg",
];

/**
 * Next.js turns the regular expression of `htmlLimitedBots` into a string in the config that it reads. The dev server
 * reads the config more than once, so each read gets a new one, which still has the regular expression.
 * @returns {import("next").NextConfig}
 */
export default function config() {
	return {
		// Every page gets its title, description and preview picture in its head, before the rest of the page.
		// Otherwise Next.js only waits for them for the link previews that it knows, and adds them at the end of the
		// page for the others, which some apps don't read.
		htmlLimitedBots: /.*/,
		// The previews of shared fights and lists read these files while the server runs, so they're deployed with it.
		outputFileTracingIncludes: {
			"/fight/**": PREVIEW_FILES,
			"/list/**": PREVIEW_FILES,
		},
	};
}
