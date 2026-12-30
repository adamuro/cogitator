# Contributing to Cogitator

Thanks for helping to make Cogitator better. It's a hobby project with one maintainer, so small, focused changes are the easiest to take. Everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Reporting a rule that's read wrong

This is the most useful help of all, because no test knows every datasheet.

1. Check [docs/rules.md](docs/rules.md) first. Some rules are left out on purpose, which the settings of a unit name after "Not counted", and some abilities start switched off because they depend on something that only you know, such as an objective marker.
2. Open the fight and press **Report a bug**, at the top of the page or in the menu on phones. It opens the forms on GitHub with the link to the fight filled in, which holds both units with everything that you set.
3. Pick **A rule is wrong**, and say what the app does and what should happen.

Please describe rules in your own words, and say where they're from, such as a codex, a FAQ or a page of Wahapedia. Their text belongs to Games Workshop, so don't paste it into issues.

## Bugs and ideas

[Open an issue](https://github.com/adamuro/cogitator/issues/new/choose) with the form for a bug or for an idea. For an idea, the situation in a game where you'd use it helps more than how it should look.

## Pull requests

For anything bigger than a small fix, open an issue first, so that we can agree on the approach before you spend time on it. An easy one to start with is a nickname that the search for units doesn't know yet, which is one line in [`src/catalogue/nicknames.ts`](src/catalogue/nicknames.ts).

1. Set up the app as [docs/development.md](docs/development.md) describes, and make a branch for your change. [docs/architecture.md](docs/architecture.md) shows where things are.
2. Add tests for what you change, in the `tests` folder next to the code. A rule gets a test with the situation that it's for. A new page or window gets a line in [`browser-tests/layout.spec.ts`](browser-tests/layout.spec.ts), which checks that it fits every screen.
3. Before you push, run `npm test`, `npm run typecheck` and `npm run check`. CI runs the same three on every pull request, and the [tests in a browser](docs/development.md#tests-in-a-browser), which are worth running yourself if you change what's on the page.
4. If the change shows, add screenshots of it on a phone and on a wide screen.
5. If it changes how a rule is read or which rules are included, look at what it does to every unit with [`npm run compare-units`](docs/development.md#unit-data), and update [docs/rules.md](docs/rules.md), and the [How it works](src/app/how-it-works/page.tsx) page if players would notice.
6. If players would notice the change, add a line for it under today's date in [CHANGELOG.md](CHANGELOG.md), in plain words. A line that only developers would notice starts with "For developers:", and the site leaves it out. Leave out the link to the commit: it's added once the change is merged.

## What the project sticks to

- **No rules text.** Don't add the text of Games Workshop's rules to the data, the pages or the texts for search engines. Names, characteristics, points and keywords are fine. Describe what a rule does in your own words, with the functions in [`src/battle/describe.ts`](src/battle/describe.ts).
- **Rules for a part of a unit only change that part.** A shield generator only protects the model that carries it, and a rule for one weapon or keyword only changes those. When a rule can't be limited to its part, leave it out rather than give it to the whole unit.
- **Read the easy rules, skip only the awkward ones.** A rule is worth reading even if players could set it by hand, such as one that only changes a profile. Leave out only rules that don't fit the simulation, and add them and the reason to [docs/rules.md](docs/rules.md).
- **Abilities that depend on the game start switched off**, such as those that need an objective marker or only work once per battle. Players switch them on.
- **No Warhammer Legends units.**
- **Easy to use.** Short labels instead of explanations, the final result first, and nothing that makes the page jump while results arrive.

## Code

- Biome formats and lints the code: `npm run check:write` fixes what it can.
- Comments say why, in plain sentences. Exported functions and types get a short doc comment.
- Tests read as sentences: `describe("loadouts")` with `it("list the wargear that isn't a weapon too")`.

## Commit messages

- A title of at most 72 characters that says what changes, in the imperative, such as "Rank the units of an imported list in Best attackers".
- A body, wrapped at 72 characters, that says what changed, with examples, and how it was checked.

## License

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE) of the project.
