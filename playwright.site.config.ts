import { defineConfig, devices } from "@playwright/test";
import { SITE_URL } from "./src/lib/site";

/**
 * A look at the live site in a browser, with `npm run check-site`. The other tests use a build of their own with a few
 * units of their own, so they can't see what only the live site has: the real units, the numbers of the best units, its
 * server, its database and its secrets.
 */
export default defineConfig({
	testDir: "browser-tests",
	testMatch: "site.check.ts",
	timeout: 60_000,
	expect: { timeout: 20_000 },
	// A moment without a connection isn't worth an email.
	retries: 2,
	reporter: process.env.CI ? [["list"], ["github"]] : "list",
	use: {
		...devices["Desktop Chrome"],
		baseURL: SITE_URL,
		actionTimeout: 20_000,
		navigationTimeout: 20_000,
		screenshot: "only-on-failure",
		trace: "on-first-retry",
	},
});
