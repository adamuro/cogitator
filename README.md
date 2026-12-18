# Cogitator

Shows how a fight between two Warhammer 40,000 units will usually end. You choose an attacker and a defender, and the app plays out the activation 10,000 times with the 11th edition rules. More units can then attack the same target, one after the other.

## Getting started

```sh
npm install
cp .env.example .env
npm run update-units
npm run dev
```

Then open http://localhost:3000. The app works without the database in `.env`, which is only for accounts and the fights that signed-in players save.

Before you push, run `npm test`, `npm run typecheck` and `npm run check`.

## Unit data

`npm run update-units` downloads the [data export of Wahapedia](https://wahapedia.ru/wh40k11ed/the-rules/data-export) and turns it into `public/units.json`, and `public/details.json` with what only the full profiles of the units show and load: the names of their abilities, and their faction keywords. Neither file has the text of the rules, which belongs to Games Workshop. The app describes what it uses of them in its own words. Run it again when the rules change. The export leaves out wargear that a faction describes once for all of its units, such as the drones of the T'au Empire, so the script reads it from the faction's page. If that page can't be downloaded, the units are saved without it.

The files aren't in git because the data belongs to Games Workshop. A deployment has to create them before the build:

```sh
npm run update-units && npm run build
```

On Vercel, `vercel.json` does this. The "Update units" workflow redeploys every Monday, so that new rules arrive without a code change. It needs a [deploy hook](https://vercel.com/docs/deploy-hooks) for the production branch, saved as the `VERCEL_DEPLOY_HOOK` secret of the repository. It can also be started by hand from the Actions tab.

Without the files, players can still create custom units.

## Core rules

The core rules, such as the attack sequence, cover and the weapon abilities, are written into `src/simulation`, so updating the unit data doesn't bring new ones. `npm run check-rules` compares the [core rules](https://wahapedia.ru/wh40k11ed/the-rules/core-rules/) and their [appendix](https://wahapedia.ru/wh40k11ed/the-rules/rules-appendix/) with the version that the simulation was last checked against, errata and FAQs included, and lists what's different. Once the simulation follows the new rules, `npm run check-rules -- --update` saves that version in `scripts/core-rules.json`. The file only has hashes, because the text belongs to Games Workshop.

The "Check core rules" workflow does the same every Monday and fails if anything is different, so that GitHub sends an email. The page of the run shows what has changed.

## Without a connection

Built apps register `public/sw.js`, a service worker that keeps the app working once it has been opened. It saves the pages, the unit data and every file that they need, and updates them whenever the network answers within 3 seconds. Phones can install the app from the browser's menu, with the manifest in `src/app/manifest.ts`. Offline, links to fights still open, and signed-in players see the fights that their account had when it was last reached, but can't change them.

`npm run dev` removes the service worker. On localhost it waits for the server however long it takes, so the development server always takes over from `npm run preview`. `npm run typecheck` also checks the service worker, with `tsconfig.sw.json`.

## Where things are

| Folder                   | Contents                                                                                   |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `src/simulation`         | The rules of an activation, and of several in a row. This runs in a web worker.            |
| `src/catalogue`          | The units of the game: the search, and the import of the Wahapedia tables.                 |
| `src/battle`             | The units as the player has set them up, and what the simulation needs to know about them. |
| `src/components/battle`  | The page, and the panels of both sides.                                                    |
| `src/components/results` | The charts and tables.                                                                     |

## How the rules are read

- **Abilities of units** are read from their text. Some start switched off: those that depend on something only the player knows, such as an objective marker, those that only work once or twice per battle, those that the player picks from a list, and psychic abilities. An aura counts for the unit that has it if it's one of those that the aura helps, but not for units nearby. Players can add that as a modifier.
- **Stratagems, detachments, enhancements and army rules** are read the same way, if they change a fight of the unit that they're for. Of the core stratagems, those are Command Re-roll, Epic Challenge, Explosives, Crushing Impact and Smokescreen, while Fire Overwatch is a switch of its own. In another army, allies only have the detachments that can take them, and they lose the rules that ask for their own army.
- **Stratagems of earlier phases** count if they last until the attacks, such as those of the Command phase. A unit is offered the version for its keywords, and a stratagem that helps another unit than its target is offered to the unit that it helps.
- **Rules for a part of a unit** only change that part, such as the weapons that they name, the models with a keyword, or the characters whom Tyrant Guard protect. Rules for critical wounds only change the attacks that cause them.
- **Wargear options** are read from their text too. A model that takes a weapon or a piece of wargear gives up what its option replaces, and what one choice gives together, such as an assault cannon and a power fist, comes and goes together. Options for units of some sizes, such as the special weapons of ten Vespid Stingwings, are only offered at those sizes, and a unit that becomes too small gets back what they replaced. Warhammer Legends datasheets aren't included.
- **Cover** makes ranged attacks hit on a result that's 1 worse. Stealth gives cover to a unit whose models all have it, and Ignores Cover can't take that away, only cover from anything else.
- **Heavy** weapons get +1 to hit if no model of the unit moved more than 3". Rules for units that are stationary need one that didn't move at all.
- **Engaged units** shoot at the unit that they're engaged with, within half range. Models that aren't Monsters or Vehicles only use Close-Quarters weapons and pistols then, so they draw those that they carry. Monsters and Vehicles use everything except Blast weapons, at -1 to hit unless the weapon is Close-Quarters, and can also shoot at other units. A Monster or Vehicle that's engaged with another unit of the attacker's army can be shot at too, at -1 to hit and without Blast weapons.
- **Devastating Wounds** can't be saved, but abilities that reduce the damage of an attack reduce theirs too.
- **Damage 0**, like the Stealth Drones of a Ghostkeel, is chosen once the saves are rolled, for one of the failed ones or for a Devastating Wound, before its damage is rolled. It's kept for the weapon whose attacks do the most damage, even when that weapon attacks last. Rules that need a failed save don't work against Devastating Wounds, so they're used first, and those for the first failed save, like Channeller Stones, are used on the first one.
- **Miracle and Fate dice** replace one roll of the activation with an unmodified roll of their value. The attacker uses one on the weapon that gains most from it, and the defender on the most dangerous attack whose save it passes, even when its weapon attacks last. The defender decides before rolling the save, and such a roll isn't re-rolled.
- **Limited re-rolls**, like a Command Re-roll, are used once that gains at least as much on average as keeping them for the rolls still to come. Of several dice rolled together, one is re-rolled. Nothing re-rolls the hit rolls of indirect fire and Fire Overwatch.
- **The last model** that Damage 0, or a die or re-roll for its saves, can protect gets whichever choice gives it the best chance to survive the activation, worked out from everything that the remaining attacks can do. So it doesn't die holding them back for a later weapon, and it keeps a die when the save would likely succeed anyway.
- **Several attackers**, up to eight, attack one after the other, each of them what the ones before have left. What the defender can only use a few times, such as Damage 0 or a Miracle dice, has to last for all of them. A stratagem that only works against one enemy unit, such as Armour of Contempt, is used once while they shoot and once while they fight, each time against the attacker where it saves the most wounds in the end. Two attackers can't use the same stratagem in the same phase.
- **The best attackers** are the units of an army that need the fewest points to destroy the defender on average: what a unit costs, times how many attacks like its own that takes. Each of them is the only attacker, at the size that it starts with, in the situation of the attacker that it would replace and with the same detachments and army rules, but without a stratagem. It gets the weapons that do the most damage to this defender: the change to its loadout that adds the most damage comes first, until none adds any. Weapons of which the options don't say how many there can be stay as they are. Characters that join units are only ranked together with them: next to each unit on its own, there's the same unit with the character with which it needs the fewest points and, if that's a named one, with the best of the others too. These pairs have one character, without an enhancement.
- **Mortal wounds** of rules like Explosives come before the attacks, or after them if the rule says so. Those of a phase go with its attacks, those of a charge need the unit to have charged, and the others can go with any attack. In the charts, the dice are attacks, and each mortal wound is a hit, a wound and unsaved. Rules that need the target to fail a test, to move or to be destroyed aren't included.
- **Lethal Hits** are used unless the attack is better off with a chance of a critical wound.
- **Damage re-rolls** are used for results below the average.
- **Saving throws** are made from the lowest to the highest roll. While the defender has a die that it can use for one of them, it rolls them one at a time instead. Characters are attacked last, except by weapons with Precision.
