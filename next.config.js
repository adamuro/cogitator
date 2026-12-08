/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
	// Every page gets its title, description and preview picture in its head, before the rest of the page. Next.js
	// otherwise only waits for them for link previews that it knows, and gives the others the page without them,
	// adding them at the end. Apps such as Messenger then show no preview of a shared fight, whose preview has to be
	// played out first.
	htmlLimitedBots: /.*/,
	// The previews of shared fights read these files while the server runs, so they're deployed with it.
	outputFileTracingIncludes: {
		"/fight/**": [
			"./public/units.json",
			"./src/server/fonts/*.woff",
			"./src/components/logo.png",
			"./src/app/opengraph-image.jpg",
		],
	},
};

export default config;
