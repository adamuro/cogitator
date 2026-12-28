import { defineConfig, devices } from "@playwright/test";

/** Next to the development server, which can keep running on port 3000. */
const URL = "http://localhost:3100";
const isCI = Boolean(process.env.CI);
/** The units that the server opens links to fights with. The browser gets the same ones from the tests themselves. */
const UNITS_FILE = "test-results/units.json";
/** What the build makes the pages with the best units from. */
const TARGETS_FILE = "test-results/targets.json";

/** Text is as wide as on real devices, rather than each letter being rounded to whole pixels, as Chrome does on Linux. */
const CHROME = { launchOptions: { args: ["--font-render-hinting=none"] } };

/**
 * The tests that use the app in a browser, on computers and on phones, in Chrome's engine and in Safari's, which every
 * browser on iPhones runs on. They run with `npm run test:browser`, which builds the app first, so that they see what
 * players get.
 */
export default defineConfig({
	testDir: "browser-tests",
	fullyParallel: true,
	// The fights are played out for real, which takes the computers of GitHub longer than most others.
	timeout: 60_000,
	expect: { timeout: 10_000 },
	forbidOnly: isCI,
	// A test that only passes the second time is reported as flaky, with a recording of the first.
	retries: isCI ? 1 : 0,
	reporter: isCI ? [["list"], ["github"]] : "list",
	use: {
		baseURL: URL,
		// A button that isn't there fails the test now, rather than once the whole test has run out of time. Buttons can
		// only be pressed once they hold still, and big windows take seconds to draw without a graphics card, above all in
		// Safari's engine and on a busy computer.
		actionTimeout: 15_000,
		// The service worker would load the real units past the tests, which have their own.
		serviceWorkers: "block",
		screenshot: "only-on-failure",
		trace: "on-first-retry",
	},
	projects: [
		{ name: "computer", use: { ...devices["Desktop Chrome"], ...CHROME } },
		{ name: "phone", use: { ...devices["Pixel 7"], ...CHROME } },
		{ name: "mac", use: devices["Desktop Safari"] },
		{ name: "iphone", use: devices["iPhone 15"] },
	],
	webServer: {
		command: [
			`npx tsx browser-tests/save-data.ts ${UNITS_FILE} ${TARGETS_FILE}`,
			"npm run build",
			`npm start -- --port ${new globalThis.URL(URL).port}`,
		].join(" && "),
		url: URL,
		timeout: 180_000,
		reuseExistingServer: !isCI,
		// In place of those of .env, so that the tests never reach a real database or a real account.
		env: {
			UNITS_FILE,
			TARGETS_FILE,
			SKIP_ENV_VALIDATION: "1",
			DATABASE_URL: "postgresql://localhost:1/none",
			BETTER_AUTH_SECRET: "",
			GOOGLE_CLIENT_ID: "",
			GOOGLE_CLIENT_SECRET: "",
			DISCORD_CLIENT_ID: "",
			DISCORD_CLIENT_SECRET: "",
		},
	},
});
