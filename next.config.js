/**
 * Run `build` or `dev` with `SKIP_ENV_VALIDATION` to skip env validation. This is especially useful
 * for Docker builds.
 */
import "./src/env.js";

/** @type {import("next").NextConfig} */
const config = {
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
