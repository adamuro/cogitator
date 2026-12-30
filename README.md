<p align="center">
  <a href="https://www.cogitator.pro">
    <img src="src/app/opengraph-image.jpg" alt="Cogitator, a Warhammer 40k damage calculator" width="720">
  </a>
</p>

<p align="center">
  A free damage calculator for Warhammer 40,000, 11th edition.<br>
  Pick an attacker and a defender, and Cogitator plays out the attack 10,000 times, roll by roll, to show how it usually ends.
</p>

<p align="center">
  <a href="https://www.cogitator.pro"><strong>Open Cogitator</strong></a>
  &nbsp;·&nbsp;
  <a href="https://www.cogitator.pro/how-it-works">How it works</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/adamuro/cogitator/issues/new?template=1-rule.yml">Report a rule mistake</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">What's new</a>
</p>

<p align="center">
  <a href="https://github.com/adamuro/cogitator/actions/workflows/tests.yaml"><img src="https://github.com/adamuro/cogitator/actions/workflows/tests.yaml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

![Hellblasters shooting Khorne Berzerkers in Cogitator: 3 models slain on average, the chance of every result, and the steps of the attack](docs/images/fight.webp)

## What it does

- **The whole attack.** Hits, wounds, saves and damage, with the weapon abilities, the abilities of both units, of the characters that join them and of their wargear, and the detachments, enhancements, army rules and a stratagem for each side.
- **More than an average.** The chance of every result, in models and in wounds, what each weapon adds to it, and what's left of the target if the same attack happens again and again.
- **Several attackers.** Up to eight units attack the same target one after the other, each of them what the ones before have left.
- **The best attackers.** The units of an army, with the attackers that you saved for it, or those of your own list, ranked by the points that it takes to destroy your target.
- **The best units against popular targets.** From Boyz to the Silent King, [Best units](https://www.cogitator.pro/best-units-against) shows which units of every army destroy a target with the fewest points, updated every week.
- **Your list against theirs.** The three units of your list that do the most to each unit of another one, and the three best targets of each of yours, by wounds or by points, shooting or fighting. Each of them opens as a fight, and so do several that attack the same target together.
- **Your army lists.** Import a list from the Warhammer 40,000 app, New Recruit, ListForge, BattleScribe (`.ros` and `.rosz`) or Yellowscribe, and pick its units as you built them. Share a list with a link or a QR code, so that your opponent can compare it with theirs. Lists stay in your browser, or in your account once you sign in.
- **Custom units.** Enter the models and weapons yourself, for anything that isn't in the data.
- **Free, on any device.** No ads, and no account needed. Share a fight with a link, install the app on your phone, and keep using it without a connection. Signing in with Google or Discord keeps your saved fights on all of your devices.

<table>
  <tr>
    <td><img src="docs/images/best-attackers.webp" alt="Best attackers against Khorne Berzerkers: the units of the Space Marines, ranked by the points that they need to destroy them"></td>
    <td width="26%"><img src="docs/images/fight-phone.webp" alt="The same fight on a phone"></td>
  </tr>
  <tr>
    <td>The best attackers of the Space Marines against Khorne Berzerkers.</td>
    <td>The same fight on a phone.</td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/images/matchups.webp" alt="Matchups: every unit of an Ork list, each with the three units of a Space Marine list that do the most to it"></td>
    <td width="50%"><img src="docs/images/best-units.webp" alt="Best units against a Land Raider: the three best of every army, by the points that it takes to destroy one"></td>
  </tr>
  <tr>
    <td>Your list against theirs: what does the most to each of their units.</td>
    <td>The units of every army that destroy a Land Raider with the fewest points.</td>
  </tr>
</table>

![An imported army list: each unit with its ranged and melee weapons, its enhancement and its points](docs/images/imported-list.webp)

## How it works

Each weapon of the attacker takes the same steps as at the table: the attacks, the hit and wound rolls, the saves, the damage and Feel No Pain, with every modifier, re-roll and critical result. Then it starts again with a fresh target, 10,000 times, in a web worker in your browser. That usually takes less than a second, and the same fight always gives the same result.

The core rules are written into the simulation. The units, with their abilities, stratagems and detachments, come from the data export of [Wahapedia](https://wahapedia.ru/), updated every week, and Cogitator reads their rules into effects that the simulation understands. Where the rules leave a choice open, such as when to spend a Command Re-roll, [docs/rules.md](docs/rules.md) says how the app makes it. It leaves out the attacks that the target makes in return, the auras of units nearby, movement and line of sight, and Warhammer Legends units. A few rules that work like no others aren't counted either, and the settings of a unit name those that could change its fight.

## Running it yourself

You need [Node.js](https://nodejs.org/) 26, which `nvm use` picks from `.nvmrc`.

```sh
npm install
cp .env.example .env
npm run update-units
npm run dev
```

Then open http://localhost:3000. Only accounts need a database; everything else works as it is. [docs/development.md](docs/development.md) has the rest: the commands, where the code is, the weekly updates of the unit data, the best units and the core rules, the service worker, and deploying. [docs/architecture.md](docs/architecture.md) explains how the parts fit together, from the datasheets to the charts.

Cogitator is built with [Next.js](https://nextjs.org/), React, TypeScript and Tailwind CSS. Saved fights use tRPC, Drizzle and PostgreSQL, and signing in uses Better Auth. Jest and Playwright run the tests, and Biome lints and formats the code.

## Contributing

The most useful help is a report of a rule that the app reads wrong: [open an issue](https://github.com/adamuro/cogitator/issues/new?template=1-rule.yml) with a link to the fight, which the Share button makes. Bug reports, ideas and pull requests are welcome too. [CONTRIBUTING.md](CONTRIBUTING.md) explains how, and everyone who takes part follows the [code of conduct](CODE_OF_CONDUCT.md). Security problems go to contact@cogitator.pro, as [SECURITY.md](SECURITY.md) explains.

## License

The code is under the [MIT License](LICENSE). It doesn't cover the name Cogitator or its logo and icons (the logo drawn in `src/components/logo.tsx` and `src/components/blade.ts`, `src/components/mark.png`, `public/icons`, and the icons and sharing image in `src/app`), so a copy of the app needs a name and a look of its own.

Cogitator is unofficial, and isn't made or endorsed by Games Workshop. Warhammer 40,000, and the names and rules of its armies and units, belong to Games Workshop. The unit data comes from [Wahapedia](https://wahapedia.ru/) when the app is built, and isn't part of this repository.
