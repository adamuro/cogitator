# Architecture

How Cogitator turns the datasheets into a fight and the fight into charts. For setting the app up and the commands, see [development.md](development.md); for how it reads the rules, see [rules.md](rules.md).

Nearly all of the app runs in the browser. The server only prepares the pages of shared links, signs players in, keeps the fights that they save and the lists that they import in their account, and passes lists on from Yellowscribe.

```mermaid
flowchart TD
    export[("Wahapedia export")] -- "npm run update-units" --> importer["Import<br>src/catalogue/import"]
    importer --> data[("public/units.json<br>public/details.json")]
    data --> catalogue["Catalogue<br>src/catalogue"]
    catalogue --> battle["Battle<br>src/battle"]
    lists["Army lists<br>src/lists"] --> battle
    panels["Panels<br>src/components/battle"] <--> battle
    battle -- "getFight()" --> fight["Fight"]
    fight --> worker["Simulation worker<br>src/simulation"]
    worker -- "SimulationResult" --> results["Charts and tables<br>src/components/results"]
    battle --> ranking["Best attackers and matchups<br>their own workers"]
    ranking -- "npm run update-targets" --> targets[("Best units against each target<br>best-units.json")]
    battle <-- "SharedFight" --> links["Links and saved fights<br>src/battle/share.ts"]
    links <--> server["Server<br>shared links, accounts"]
```

## From the export to the catalogue

`npm run update-units` ([scripts/update-units.ts](../scripts/update-units.ts)) downloads the tables of the Wahapedia export, and `buildCatalogue()` in [src/catalogue/import](../src/catalogue/import/index.ts) combines them into units, stratagems, detachments and enhancements. Most of the work is reading text:

- **Wargear options** ([options.ts](../src/catalogue/import/options.ts)) become limits on each weapon: who can take it, how many, and what it replaces or comes with.
- **Abilities** ([abilities.ts](../src/catalogue/import/abilities.ts)) are read sentence by sentence. [phrases.ts](../src/catalogue/import/phrases.ts) has the phrases that it knows, such as a re-roll, a modifier or a condition. Each phrase that matches becomes part of an `Effect` and is removed, so that what's left shows what isn't understood. A rule with nothing that it can read changes nothing in fights.
- **What isn't counted** ([uncounted.ts](../src/catalogue/import/uncounted.ts)) are the rules that the import couldn't read, but that use the words of rules about a fight, such as "hit roll" or "invulnerable save". The catalogue has their names, and which side and type of attack they're about, so that the settings of a unit can name them, and its full profile can tell them from abilities that don't change a fight.
- **Stratagems, detachments and army rules** ([stratagems.ts](../src/catalogue/import/stratagems.ts), [detachments.ts](../src/catalogue/import/detachments.ts), [army-rules.ts](../src/catalogue/import/army-rules.ts)) are read the same way, together with the keywords of the units that they're for.

Before anything is saved, [check.ts](../src/catalogue/import/check.ts) makes sure that the export is complete. [compare.ts](../src/catalogue/import/compare.ts) compares the rules with those of an older version, to find the ones that the import can't read any more. [development.md](development.md#unit-data) says when both of them run. Only the numbers, keywords and effects are saved, in `public/units.json`. `public/details.json` has what only the full profiles show: the names of the abilities and the faction keywords. Neither file has the text of the rules, and neither is in git. The types of the catalogue are in [src/catalogue/types.ts](../src/catalogue/types.ts), and the effects that the simulation knows in [src/simulation/effects.ts](../src/simulation/effects.ts).

In the browser, a script in the page asks for the units while the app is still loading ([src/lib/units.ts](../src/lib/units.ts)), so that both arrive together. `CatalogueProvider` ([src/hooks/catalogue.tsx](../src/hooks/catalogue.tsx)) takes them from there for the whole page, which gets them with `useCatalogue()`, and [src/catalogue/search.ts](../src/catalogue/search.ts) groups them by army and finds them by what the player types.

The search gives each unit a cost for how well it fits, shows the cheapest first, and leaves out those that cost a lot more. Words that sound the same ([spelling.ts](../src/catalogue/spelling.ts)) cost a little, and [nicknames.ts](../src/catalogue/nicknames.ts) has the names that players use for some units and armies. Mistakes and words that no unit has are only allowed if nothing fits without them, so a guess never hides what the player typed.

## A battle

A `Battle` ([src/battle/types.ts](../src/battle/types.ts)) is everything that the player has set up: the attacker and the defender, shooting or fighting, the situation, a stratagem for each side, the detachments of each army, and the units that attack the same target afterwards.

Each `BattleUnit` has its own copy of its datasheets, so that the player can change anything about it: the unit and the characters attached to it, its models, weapons, wargear, abilities and enhancement. [src/battle/unit.ts](../src/battle/unit.ts) creates units, attaches characters and changes their weapons and wargear within the limits of the options. Once the catalogue loads, [refresh.ts](../src/battle/refresh.ts) gives the units of a remembered or saved fight the latest rules of their datasheets, and keeps what the player chose.

The panels in [src/components/battle](../src/components/battle/index.tsx) show the battle and change it. The browser remembers it between visits with `useStoredState()`. It also remembers the last units that left a fight, for each side ([recent.ts](../src/battle/recent.ts)). They come first when the player chooses a unit, set up as they had it, and are kept the same way as [saved ones](#links-and-saved-fights), so that they get the latest rules too. One that was a saved unit has its name, and opens as it was saved.

## From a battle to a fight

`getFight()` in [src/battle/simulation.ts](../src/battle/simulation.ts) turns a battle into a `Fight` ([src/simulation/types.ts](../src/simulation/types.ts)), which is all that the simulation needs:

- **The attack:** each weapon that the unit uses for this type of attack, with how many of it, its profile and its effects. The rules of the army, the detachments, the enhancement and the stratagem are added first, each to the models that it's for.
- **The target:** its models in groups with the same characteristics, in the order in which the defender loses them, with their keywords and effects.

The simulation knows nothing about datasheets, armies or the player's choices. A rule that only changes some models, such as a shield generator, makes a group of its own, so that it can't reach the rest of the unit.

## Playing out a fight

[useAnalysis()](../src/hooks/analysis.ts) sends each new fight to a web worker ([src/simulation/worker.ts](../src/simulation/worker.ts)), so that the page stays smooth. Only the fight of a shared link comes [with its result](#links-and-saved-fights). The worker starts with the app's script, before there's a fight, so that the first result doesn't have to wait for its files too. A newer fight stops the one before, and the page keeps showing the last result until the new one is ready. If the files of the worker don't load, the page says so, and the fight is sent again once the connection is back or the player tries again.

`simulate()` ([simulate.ts](../src/simulation/simulate.ts)) plays the fight out 10,000 times, or as few as 500 if it has a huge number of attacks:

1. `resolveAttack()` ([resolve.ts](../src/simulation/resolve.ts)) works out everything about each weapon that doesn't need dice: what it hits on and its abilities, and against each group of the target what it wounds on, the save, Feel No Pain and the re-rolls.
2. For each run, `attackWith()` ([attack.ts](../src/simulation/attack.ts)) rolls every attack of each weapon through the steps of the core rules, and `DefendingUnit` ([unit.ts](../src/simulation/unit.ts)) keeps track of the wounds of the target.
3. `Activation` ([activation.ts](../src/simulation/activation.ts)) holds what a side can only use a few times, such as a Miracle dice or a Command Re-roll, and spends it where it's worth most. For re-rolls, and for rolls that a rule changes to a 6, [changes.ts](../src/simulation/changes.ts) works out what it's worth to keep one for later. For the defender's last model, [survival.ts](../src/simulation/survival.ts) works out its exact chance to survive with and without it.
4. `Recorder` ([recorder.ts](../src/simulation/recorder.ts)) counts each step of each weapon, and the chance of every result.

The dice come from a fixed seed, so the same fight always gives the same numbers, in the browser and on the server. After the result, [repeats.ts](../src/simulation/repeats.ts) works out how many activations like this one it takes to destroy the unit. With several attackers, [sequence.ts](../src/simulation/sequence.ts) plays them out one after the other against the same target.

The charts and tables of [src/components/results](../src/components/results/index.tsx) draw the result.

## Best attackers

[src/battle/ranking.ts](../src/battle/ranking.ts) ranks the units of an army or of an imported list against the defender. For an army, it looks for the weapons that do the most damage, one change at a time, and pairs units with their best characters. The attackers that the player saved for the army are ranked too, each by the attack that it was saved with. [src/hooks/ranking.ts](../src/hooks/ranking.ts) has the units ranked by [ranking-worker.ts](../src/battle/ranking-worker.ts), and shows the list once all of them are. It remembers an army apart from its saved attackers, so that saving another one doesn't rank the whole army again.

## Best units against each target

The pages below `/best-units-against` have the best attackers ready, for the targets in [src/targets/list.ts](../src/targets/list.ts). Ranking every army against one of them takes about a minute, too long for a visit, and against all of them about an hour, too long for a build, so `npm run update-targets` ([scripts/update-targets.ts](../scripts/update-targets.ts)) does it in advance, see [development.md](development.md#best-units). [best-units.ts](../src/targets/best-units.ts) picks the units: five of each army for shooting and for fighting, which have charged, and only those that can destroy the target within the five rounds of a battle. A chapter only lists its own units, next to those of the Space Marines.

The numbers are in `best-units.json`, with the fight of each unit as a link carries it. A workflow makes the file every week, and each build downloads it and makes the pages from it ([read.ts](../src/targets/read.ts)), so visitors only ever load the page that they open. Everything is in the HTML from the start, where search engines find it, and [unit-cards.tsx](../src/components/targets/unit-cards.tsx) shows the type of attack and the army that the player chooses. A unit opens its fight in the app, which shows the same numbers. Until what a link leads to is there, the link itself shows that it's loading ([links.tsx](../src/components/targets/links.tsx)).

## Matchups

[src/battle/matchups.ts](../src/battle/matchups.ts) has each unit of an imported list attack each unit of another one, and picks those that do the most to each target, or the targets that each unit does the most to. [matchups.tsx](../src/components/battle/matchups.tsx) shows either, from the same fights. The battle that it opens for one of them is the one that was played out, so the page shows the same numbers, only more exact. Several units that the player picked for the same target open as one battle with several attackers, which [joint-attack.tsx](../src/components/battle/joint-attack.tsx) plays out at the bottom of the window as the page does.

[useWork()](../src/hooks/work.ts) plays out what both this and the best attackers need: it shares the requests between up to six workers, says how many are done, and remembers the last answers, so that opening the window again shows them at once.

## Army lists

[src/lists](../src/lists/read.ts) reads lists in every format that it knows: rosters of BattleScribe and New Recruit (.ros, .rosz and JSON, with its own XML parser and zip reader), the text of the official app, New Recruit and ListForge, and lists that Yellowscribe keeps under a code. Browsers can't ask Yellowscribe themselves, so [src/app/api/yellowscribe](../src/app/api/yellowscribe/route.ts) does. [match.ts](../src/lists/match.ts) finds the army, the detachments and the units in the catalogue, and sets each unit up as the list has it, with what couldn't be found.

The browser keeps up to 20 lists as they were read ([stored.ts](../src/lists/stored.ts)), and matches them again each time they open, so that they get the latest datasheets. Once the player signs in, their account keeps them instead ([imported-lists.tsx](../src/hooks/imported-lists.tsx), [lists.ts](../src/server/api/routers/lists.ts)). Each list goes to the browser first and moves to the account as soon as it can be reached, so that importing works without a connection too. Their units show above the armies when the player picks a unit, and in My lists ([my-lists.tsx](../src/components/battle/my-lists.tsx)), which puts one on either side of the fight, ranks a list against the defender or compares two lists.

A list can be shared too, with a link that has all of it ([share.ts](../src/lists/share.ts)), usually in 200 to 500 characters for 2,000 points. It holds what was found in the catalogue, and doesn't spell out the names: a few characters made from the letters of a name stand for it. They're the same after an update, wherever that puts the unit, so what they're made from can't change without breaking the links that players have shared. A test opens one of the first version. Only names that the catalogue doesn't have, or whose characters stand for another one too, are spelled out.

My lists also shows that link as a QR code, which the opponent can scan at the table ([list-code.tsx](../src/components/battle/list-code.tsx)). It's drawn in the browser ([qr-code.ts](../src/lib/qr-code.ts)), so only the phone that scans it needs a connection. The shorter the link, the bigger the dots of its code, and the easier it is to scan.

Opening such a link shows the list in My lists, before the player's own ones. It works like them, but is only there until the tab is closed, unless the player adds it. A link can also be pasted where lists are imported.

A list that the player has already isn't there twice: theirs opens instead, whether it comes again as a link, a text or a file (`findSame()` in [import.ts](../src/lists/import.ts)). A link has the id of its list in it, so it's known again on all of the player's devices, and by friends who added it, whatever each of them calls it. Otherwise, lists are the same if they have the same units, set up the same way, and the same name. Those that only differ in their names stay apart, since the names tell the player which is which.

## Going back

The app is a single page, so going back, which phones do with a button or a swipe, would leave it. That's why everything that the player opens adds an entry to the browser's history ([open-steps.ts](../src/lib/open-steps.ts)). Going back takes back what was opened last, and closing it in the app takes its entry away again.

- **Windows and menus** do this on their own: `Dialog`, `Sheet` and `Popover` in [src/components/ui](../src/components/ui) use `useWindow()` ([back.ts](../src/hooks/back.ts)). What has steps of its own in one, such as the armies in the choice of another unit, uses `useBack()`. Such a step always counts as on top of its window, even if both open at once.
- **The page** goes back through the choice of both units, the fight, and the windows that fights open from ([src/battle/steps.ts](../src/battle/steps.ts), [page-steps.ts](../src/hooks/page-steps.ts)). A step only says which part of the battle is on show, so nothing that the player has set up is lost, and going forward shows it again.

## Opening quickly

Phones take longest to open the app, above all on a slow connection. That's why what's on show goes first, and everything else waits:

- **The fight of a shared link** comes with its page, already played out, and phones show it before the app has loaded. The app then takes over what's there without a change. Larger screens show a turning cog until then, because only the app can tell which columns the player has folded, and how many figures fit next to each other.
- **The units** wait for the result of a fight on phones ([units.ts](../src/lib/units.ts)). They're a third of all that loads, and the fight has what its result needs of them. On larger screens they load together with the app, and if the result is there before them, the settings next to it wait for them, so that they come in all at once ([panel-section.tsx](../src/components/battle/panel-section.tsx)).
- **Windows and menus** are only drawn once they first open, see `useIsNeeded()` in [back.ts](../src/hooks/back.ts). What's folded away, such as both panels on phones, is prepared once the rest is on show ([collapse.tsx](../src/components/ui/collapse.tsx)). If something in it is broken, the app only crashes once the player unfolds it.
- **What changes much of the page**, such as the units, a result or what the browser remembers, goes through `startTransition()` or `useDeferredValue()`. React then draws it in small steps, so that the page still answers to touches.
- **Numbers and days** are written by [number.ts](../src/lib/number.ts) and [day.ts](../src/lib/day.ts). What browsers have for that takes slow phones up to 90 milliseconds the first time.

How to measure it is in [development.md](development.md#measuring-with-lighthouse).

## Links and saved fights

A link to a fight carries a `SharedFight` ([src/battle/share.ts](../src/battle/share.ts)): the ids of the datasheets, stratagems, detachments and enhancements, and only what the player changed about them, so that it stays short. Opening `/fight/<code>` rebuilds the fight from the catalogue, with the latest rules.

The server opens the fight of a link and plays it out ([src/server/shared-fight.ts](../src/server/shared-fight.ts)), with the same simulation and seed as the browser. Its page has both the fight and its result in it, and so do the title and the picture of the link's preview ([preview.ts](../src/battle/preview.ts) and [opengraph-image.tsx](<../src/app/fight/[code]/opengraph-image.tsx>)). Next.js keeps the page after its first visit until the next deployment, which is also what brings new units. That visit is usually from the app that the link is posted in, for its preview, so players don't wait for the server. A fight that would take the server too long is left to the browser, and a link that it can't open to the app, which says so.

A link to an [army list](#army-lists), `/list/<code>`, works the same way, but the server only reads its name and its units for the title and the preview ([src/server/shared-list.ts](../src/server/shared-list.ts)). The app opens the list itself, once it has the units. The pictures of both previews have the same frame ([link-picture.tsx](../src/server/link-picture.tsx)).

The pages of the best units link to thousands of fights that nobody shares, so they use `/#fight=<code>` instead: the first page without a preview, which finds the fight in the address. [src/lib/links.ts](../src/lib/links.ts) says what each address opens. Once that's open, the app forgets the link and the address is `/` again, so reloading the page, or coming back from another one, keeps what the player has done since.

Until a fight or a list is on show, a turning cog says that it's loading ([working.tsx](../src/components/ui/working.tsx)). It's in the HTML from the start, and a script in the head of [layout.tsx](../src/app/layout.tsx) shows it if the address has something to open, so that neither a blank page nor the units to choose from come first.

If the app crashes, a page with Report a bug takes its place ([failsafe.tsx](../src/components/battle/failsafe.tsx)). The report has the error, where in the built files it happened, and the link to the fight that the browser remembers, which shows the same crash.

Saved fights, attackers and defenders are kept the same way as links. Without an account they're in the browser. With one, they go through tRPC ([src/server/api/routers/fights.ts](../src/server/api/routers/fights.ts)) to PostgreSQL ([src/server/db/schema.ts](../src/server/db/schema.ts)). Better Auth signs players in with Google or Discord ([src/server/auth.ts](../src/server/auth.ts)), and is off without their credentials. Each new sign-in deletes those of all players that have run out.

## Pages

| Route                          | What it is                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `/`                            | The app, `BattleSimulator` in [src/components/battle](../src/components/battle/index.tsx). |
| `/fight/<code>`                | The app with a shared fight, and its preview.                                              |
| `/list/<code>`                 | The app with a shared army list, and its preview.                                          |
| `/best-units-against`          | Every target that has a page.                                                              |
| `/best-units-against/<target>` | The best units against a target, see [above](#best-units-against-each-target).             |
| `/how-it-works`                | How a fight is played out, for players.                                                    |
| `/changelog`                   | What's new, read from [CHANGELOG.md](../CHANGELOG.md) when the app is built.               |
| `/privacy`, `/terms`           | The small print.                                                                           |
| `/api/auth`, `/api/trpc`       | Signing in, and the saved fights and imported lists of accounts.                           |
| `/api/yellowscribe`            | Lists from Yellowscribe.                                                                   |
| Any other                      | A page that says so and leads to the app, [not-found.tsx](../src/app/not-found.tsx).       |

[public/sw.js](../public/sw.js) keeps the unit data and every page but those of the best units working without a connection, see [development.md](development.md#without-a-connection).

## Where a change goes

| To change                             | Look in                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| How an ability or stratagem is read   | [phrases.ts](../src/catalogue/import/phrases.ts) and [abilities.ts](../src/catalogue/import/abilities.ts) |
| Which weapons a unit can take         | [options.ts](../src/catalogue/import/options.ts) and [src/battle/unit.ts](../src/battle/unit.ts)          |
| A core rule, such as a weapon ability | [resolve.ts](../src/simulation/resolve.ts) and [attack.ts](../src/simulation/attack.ts)                   |
| What a rule adds to a fight           | [src/battle/simulation.ts](../src/battle/simulation.ts)                                                   |
| How a rule is described to players    | [src/battle/describe.ts](../src/battle/describe.ts)                                                       |
| A chart or table                      | [src/components/results](../src/components/results/index.tsx)                                             |
| What going back leads to              | [src/battle/steps.ts](../src/battle/steps.ts) and [src/hooks/back.ts](../src/hooks/back.ts)               |
| A format of army lists                | [src/lists/read.ts](../src/lists/read.ts)                                                                 |
| Which targets have a page             | [src/targets/list.ts](../src/targets/list.ts), see [development.md](development.md#best-units)            |

Each of these has tests in the `tests` folder next to it. A rule gets a test with the situation that it's for. What players do on the page, and whether every page and window fits their screens, is tested in a browser ([browser-tests](../browser-tests), see [development.md](development.md#tests-in-a-browser)).
