# Development

How to run Cogitator, where its code is, and how its data and rules stay up to date. For how to send a change, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Setting up

You need [Node.js](https://nodejs.org/) 26, as in CI, which `nvm use` picks from `.nvmrc`. In VS Code, the workspace recommends the Biome extension, which formats each file when it's saved.

```sh
npm install
cp .env.example .env
npm run update-units
npm run dev
```

Then open http://localhost:3000. Everything but accounts works without filling in `.env`: the fights, the best attackers, imported lists, custom units and sharing.

`npm run dev` also writes the types of Next.js for images and routes, so start it once before `npm run typecheck` in a new clone.

Accounts, and the fights that signed-in players save, need a PostgreSQL database:

1. Set `DATABASE_URL` in `.env`. `./start-database.sh` starts one in Docker or Podman with the address that's there.
2. Run `npm run db:push` to create the tables.
3. For signing in, set `BETTER_AUTH_SECRET` and the client id and secret of Google, Discord or both. `.env.example` says where each one goes.

## Commands

| Command                    | What it does                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------- |
| `npm run dev`              | Starts the development server.                                                                       |
| `npm test`                 | Runs the tests with Jest.                                                                            |
| `npm run test:browser`     | Runs the tests in a browser. See [Tests in a browser](#tests-in-a-browser).                          |
| `npm run typecheck`        | Checks the types of the app and of the service worker.                                               |
| `npm run check`            | Lints and checks the formatting with Biome. `npm run check:write` fixes what it can.                 |
| `npm run update-units`     | Downloads the unit data and checks it. See [Unit data](#unit-data).                                  |
| `npm run compare-units`    | Lists the rules that changed since an older copy of the unit data. See [Unit data](#unit-data).      |
| `npm run download-targets` | Downloads the numbers of the best units. See [Best units](#best-units).                              |
| `npm run update-targets`   | Works out the numbers of the best units again.                                                       |
| `npm run check-rules`      | Compares the core rules with the version that the simulation follows. See [Core rules](#core-rules). |
| `npm run check-site`       | Uses the live site in a browser. See [What runs by itself](#what-runs-by-itself).                    |
| `npm run changelog`        | Links the new lines of `CHANGELOG.md` to their commits. See [Changelog](#changelog).                 |
| `npm run preview`          | Builds the app and serves the build, which is the only way to try the service worker.                |
| `npm run db:push`          | Creates or changes the tables of the database to match `src/server/db/schema.ts`.                    |

## Where things are

| Folder                   | Contents                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `src/simulation`         | The rules of an activation, and of several in a row. This runs in a web worker.                            |
| `src/catalogue`          | The units of the game: the search, and the import of the Wahapedia tables, which reads rules into effects. |
| `src/battle`             | The units as the player has set them up, and what the simulation needs to know about them.                 |
| `src/lists`              | Reading army lists and matching them to the catalogue.                                                     |
| `src/targets`            | The best units against each target that has a page: which targets, and how the units are picked.           |
| `src/components/battle`  | The page, and the panels of both sides.                                                                    |
| `src/components/results` | The charts and tables.                                                                                     |
| `src/app`                | The pages and API routes of Next.js.                                                                       |
| `src/server`             | Accounts, saved fights and the database.                                                                   |
| `browser-tests`          | The tests in a browser. See [Tests in a browser](#tests-in-a-browser).                                     |
| `scripts`                | The updates of the unit data and the best units, the checks of the rules and the links of the changelog.   |
| `public/sw.js`           | The service worker. See [Without a connection](#without-a-connection).                                     |

Tests are in a `tests` folder next to the code that they're for. How the parts work together is in [architecture.md](architecture.md).

## Tests in a browser

`npm run test:browser` builds the app, starts it on port 3100 and uses it as a player would, on computers and on phones, with [Playwright](https://playwright.dev/). Each test runs in the engine of Chrome and in that of Safari, which every browser on iPhones runs on. The development server can keep running. The browsers have to be installed once, for which Linux can ask for your password:

```sh
npx playwright install --with-deps chromium webkit
```

The tests are in `browser-tests`, with a few units, army lists and targets of their own, so they need neither the unit data, the numbers of the best units nor `.env`, and they never reach a database. Each of them also fails if there's an error in the console.

`layout.spec.ts` opens every page and window at eight sizes, from a small phone to a large screen, and looks for what's wrong on any of them ([layout.ts](../browser-tests/layout.ts)): text that's cut off, sticks out of its button or covers other text, buttons that can't be pressed, aren't level with the one next to them or are too close to it for a finger, fields that iPhones zoom in on, and windows that don't fit or touch the edge of the screen. Its units, models, weapons and rules have the longest names of real ones ([long-names.ts](../browser-tests/long-names.ts)), which run out of room first. A new page or window only needs a line in its list. It doesn't compare pictures, which look different on every system.

`npx playwright test lists` only runs the tests of `lists.spec.ts`, `npx playwright test --project iphone` only those on an iPhone (the others are `computer`, `phone` and `mac`), and `npx playwright test --ui` shows what they do. When one fails, there's a picture of the page in `test-results`, which CI keeps with its run for a week.

Safari itself has parts that its engine doesn't, so choosing a file, the share sheet and the keyboard are worth a look on a real iPhone when they change.

## Measuring with Lighthouse

Lighthouse, in the developer tools of Chrome, measures how quickly a page opens on a slow phone. For numbers that can be compared:

- Use an incognito window, since the extensions of a browser count as part of the page.
- Measure the live site or a build, never the development server, which is far slower. `npm run preview -- --port 3001` builds the app and serves it next to a running `npm run dev`.
- Measure both the first page and a fight. Lighthouse opens the page with what the app remembers, so once you've set up a fight, that's what it measures.
- Run it several times and take the middle, since a single run can be far off.

What the app does to open quickly is in [architecture.md](architecture.md#opening-quickly).

## Unit data

`npm run update-units` downloads the [data export of Wahapedia](https://wahapedia.ru/wh40k11ed/the-rules/data-export) and turns it into `public/units.json`, and `public/details.json` with what only the full profiles of the units show and load: the names of their abilities, and their faction keywords. Neither file has the text of the rules, which belongs to Games Workshop. The app describes what it uses of them in its own words. Run it again when the rules change. The export leaves out wargear that a faction describes once for all of its units, such as the drones of the T'au Empire, so the script reads it from the faction's page.

The script checks the data before it saves any of it ([check.ts](../src/catalogue/import/check.ts)), since Wahapedia can change its export or have a problem of its own:

- Each table has to be complete, with every column that the import reads. Those are listed in [tables.ts](../src/catalogue/import/tables.ts), and the import can't read any others.
- There can't be far less than before of anything: units, also of each army, weapons, points, abilities, the wargear on the pages of factions and so on. The numbers to compare with are in `scripts/unit-counts.json`.

If something isn't right, the script says what and fails without saving anything, so a deployment fails too and the site stays as it is. If the game really has that much less now, or the check counts something new, run `npm run update-units -- --accept` and commit the new numbers.

The script doesn't notice when a single rule goes missing, though. Wahapedia rewords one now and then, and the import can't always read the new wording. `npm run compare-units -- before.json` compares the rules in `public/units.json` with those in an older copy of it ([compare.ts](../src/catalogue/import/compare.ts)), and fails if one of them does less than before: if it isn't counted any more, has lost a part of its effects, or has to be switched on now. It also lists the other rules that have changed and the new ones that aren't counted, so it shows what a change of the import does as well. The "Check unit rules" workflow compares the units of the live site [every day](#what-runs-by-itself).

The files aren't in git because the data belongs to Games Workshop. A deployment has to create them before the build:

```sh
npm run update-units && npm run build
```

Without the files, players can still create custom units.

## Best units

The [Best units](https://www.cogitator.pro/best-units-against) pages are built from `best-units.json`, which has the numbers of every target. It isn't in git either, since it's large and changes every week. `npm run download-targets` gets the latest one, and a deployment does that before the build. Without the file, the app has no such pages.

The "Best units" workflow makes the file every week, which takes about half an hour, attaches it to the [best-units release](https://github.com/adamuro/cogitator/releases/tag/best-units) and redeploys the site. It commits nothing. It also runs for each push that changes the [list of targets](../src/targets/list.ts) or [how their best units are found](../src/targets/best-units.ts), and can be started by hand from the Actions tab, such as after a change of the simulation or the ranking, which the pages would otherwise follow on the next Monday.

To see a change on your own computer, run `npm run update-targets` after `npm run update-units`. It uses all processors, and can do just some of the targets, by the ends of their addresses:

```sh
npm run update-targets -- boyz mortarion
```

To add a target, put it in [src/targets/list.ts](../src/targets/list.ts). It gets its page once the workflow is done. A target that's gone from the unit data loses its page.

## Core rules

The core rules, such as the attack sequence, cover and the weapon abilities, are written into `src/simulation`, so updating the unit data doesn't bring new ones. `npm run check-rules` compares the [core rules](https://wahapedia.ru/wh40k11ed/the-rules/core-rules/) and their [appendix](https://wahapedia.ru/wh40k11ed/the-rules/rules-appendix/) with the version that the simulation was last checked against, errata and FAQs included, and lists what's different. Once the simulation follows the new rules, `npm run check-rules -- --update` saves that version in `scripts/core-rules.json`. The file only has hashes, because the text belongs to Games Workshop.

The "Check core rules" workflow does the same [twice a week](#what-runs-by-itself) and fails if anything is different. The page of the run shows what has changed.

How the simulation reads the rules is in [rules.md](rules.md).

## Changelog

`CHANGELOG.md` has a line for each change that players notice, under the day of its commit, and the [What's new](https://www.cogitator.pro/changelog) page shows it without the links and without the lines that start with "For developers:". The build reads it from the file. A line goes in with its change, and a commit can't name itself, so `npm run changelog` adds the links later: it finds the commit that wrote each line without one, with `git blame`, and says if that commit is from another day than the heading. Commit what it changes. The tests check that every link has a target.

## Without a connection

Built apps register `public/sw.js`, a service worker that keeps the app working once it has been opened. It saves the unit data, every page but those of the best units, and every file that they need, and updates them whenever the network answers within 3 seconds. Phones can install the app from the browser's menu, with the manifest in `src/app/manifest.ts`. Offline, links to fights and lists still open, and signed-in players see the fights that their account had when it was last reached, but can't change them.

`npm run dev` removes the service worker. On localhost it waits for the server however long it takes, so the development server always takes over from `npm run preview`. `npm run typecheck` also checks the service worker, with `tsconfig.sw.json`.

## Deploying

The site runs on Vercel, which deploys each push to `main` right away. `vercel.json` has it download the unit data and the numbers of the [best units](#best-units) before each build, and run its functions in Frankfurt, next to the database. A save takes several trips to the database, so the two belong together.

The "Update units" workflow checks the unit data every week and then redeploys, so that new rules arrive without a code change. If the data isn't right, or the site doesn't have it 20 minutes later, the workflow fails, and the page of the run shows what's wrong. It needs a [deploy hook](https://vercel.com/docs/deploy-hooks) for the production branch, saved as the `VERCEL_DEPLOY_HOOK` secret of the repository. The "Best units" workflow uses the same one.

So most pushes are deployed once. One that starts "Best units", such as with a new target, is deployed again half an hour later, when the numbers are there, and on Mondays both workflows redeploy the site for the new data.

The "Tests" workflow runs Biome, the type check and the tests for every push to `main` and every pull request, and the tests in a browser in jobs of their own, one for each engine.

## What runs by itself

These workflows start on their own, and can be started by hand from the Actions tab too:

| Workflow         | When, in UTC                      | What it does                                                 |
| ---------------- | --------------------------------- | ------------------------------------------------------------ |
| Update units     | Every day at 05:23                | Brings the [unit data](#unit-data) to the site, once a week. |
| Check core rules | On Mondays and Thursdays at 05:37 | Fails if the [core rules](#core-rules) have changed.         |
| Best units       | Every day at 06:43                | Works out the [best units](#best-units) again, once a week.  |
| Check unit rules | Every day at 09:17                | Fails if the site counts less of a [rule](#unit-data).       |
| Check the site   | Every day at 09:47                | Fails if something on the live site doesn't work.            |

GitHub leaves out a run now and then, above all at the start of an hour. That's why "Update units" and "Best units" look every day whether there's data of this week, which begins on Monday, and only go on if there's none yet.

"Check unit rules" compares the units that the site has with those that it had at the last run, because every deployment brings the latest data, not only the weekly one. It keeps them in the cache of GitHub's workflows, so there's nothing to commit. A rule that stops being counted makes one run fail, and the page of the run says which rule it is.

"Check the site" runs `npm run check-site`, which plays out the example, opens one of the best units and shares its fight, opens a shared list, and signs in as far as Google's page. The other [tests in a browser](#tests-in-a-browser) use a build of their own, so they can't see a problem with the real units, the server or the database.

When a run fails, GitHub sends an email to whoever last changed the time of that workflow. It also turns all of these off once nothing has happened in the repository for 60 days, and sends an email before that. "Enable workflow", on the page of each one under Actions, turns them on again.
