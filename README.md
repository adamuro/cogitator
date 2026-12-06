# Cogitator

Shows how a fight between two Warhammer 40,000 units will usually end. You choose an attacker and a defender, and the app plays out the activation 10,000 times with the 11th edition rules.

## Getting started

```sh
npm install
cp .env.example .env
npm run update-units
npm run dev
```

Then open http://localhost:3000. The database in `.env` doesn't have to exist, because nothing uses it yet.

Before you push, run `npm test`, `npm run typecheck` and `npm run check`.

## Unit data

`npm run update-units` downloads the [data export of Wahapedia](https://wahapedia.ru/wh40k11ed/the-rules/data-export) and turns it into `public/units.json`. Run it again when the rules change.

The file isn't in git because the data belongs to Games Workshop. A deployment has to create it before the build:

```sh
npm run update-units && npm run build
```

On Vercel, `vercel.json` does this. The "Update units" workflow redeploys every Monday, so that new rules arrive without a code change. It needs a [deploy hook](https://vercel.com/docs/deploy-hooks) for the production branch, saved as the `VERCEL_DEPLOY_HOOK` secret of the repository. It can also be started by hand from the Actions tab.

Without the file, players can still create custom units.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/simulation` | The rules of an activation. This runs in a web worker. |
| `src/catalogue` | The units of the game: the search, and the import of the Wahapedia tables. |
| `src/battle` | The two units as the player has set them up, and what the simulation needs to know about them. |
| `src/components/battle` | The page, and the panels of the two units. |
| `src/components/results` | The charts and tables. |

## How the rules are read

- **Abilities of units** are read from their text. Those that depend on something only the player knows, such as an objective marker, start switched off. Stratagems, auras and army rules aren't included, but players can add their effects as modifiers.
- **Devastating Wounds** cause as many mortal wounds as the weapon's Damage characteristic, so abilities that reduce the damage of an attack don't affect them.
- **Lethal Hits** are used unless the attack is better off with a chance of a critical wound.
- **Damage re-rolls** are used for results below the average.
- **Saving throws** are made from the lowest to the highest roll. Characters are attacked last, except by weapons with Precision.
