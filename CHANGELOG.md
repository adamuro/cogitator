# Changelog

What changed in Cogitator, newest first. Each line links to the commits that made it. The units and their rules also update every Monday, and those updates aren't listed here. The [What's new](https://www.cogitator.pro/changelog) page of the site shows the same lines, apart from those for developers.

## 2026-12-30

- The search finds units by plurals, first letters, nicknames and other spellings, such as Hellblasters, LRBT, manz or berserkers, and forgives typing mistakes. A word that no unit has, as in "10 boyz", no longer leaves the list empty.
- The units that you used last come first when you choose one, for each side, set up as you had them. Saved ones have the names that you gave them, and open as you saved them. ([84108d0])
- Show an army list to your opponent at the table: the new QR code next to Share, in My lists, opens it on their phone. ([8f9a200])
- A link to an army list has a picture in its preview, with the name of the list, its army and its units. ([8f9a200])
- If the connection drops just as a fight starts, Cogitator says that part of it didn't load, and plays the fight out once the connection is back or you press Try again. Before, it said that the fight can't be simulated. ([aeab37a])
- An imported list that's named after its detachment, such as Green Tide, keeps that name. Before, it got the name of its army. ([aeab37a])
- An imported list no longer gets the rule of a detachment that only its name mentions. ([aeab37a])
- An address that has no page leads to one that says so, with a way to Cogitator. ([aeab37a])
- On tablets, windows such as My lists no longer touch the edges of the screen. ([aeab37a])
- When you signed in on a browser, and from which IP address, is deleted once that sign-in has run out. Before, it stayed for as long as your account.
- For developers: a small library draws the QR codes, so run `npm install` after you pull. ([8f9a200])
- For developers: the browser tests find windows that touch the edge of the screen. ([aeab37a])
- For developers: the nicknames that the search knows are in `src/catalogue/nicknames.ts`, one line for each.

## 2026-12-29

- Links to fights open much faster. The result comes with the page, so phones show it before the rest of Cogitator has loaded, even on a slow connection. ([4d4a381])
- On phones and tablets, a link to a fight always opens on its result, even if you left your own settings unfolded. The browser's tab has the name of the fight for as long as it's on show. ([4d4a381])
- Share an army list with a link: the new button next to its name, in My lists, copies the link, or opens the share menu on phones. Whoever opens it sees every unit with its weapons, without an account, and can compare the list with their own or add it to theirs. Import a list takes such a link too. ([1efd9cd])
- Importing a list that you already have, as a text, a file or a link, opens yours, with the name that you gave it, instead of adding it again. ([1efd9cd])
- In My lists on phones, the name of a list has a line of its own, so that long ones take less room. ([1efd9cd])
- Lists can be imported after the connection is gone. Before, their units didn't load until it was back. ([1efd9cd])
- The Skull Cannon keeps its cannon in lists imported from the Warhammer 40,000 app. ([1efd9cd])
- A fight that you opened with a link stays as you changed it when you come back from another page, such as How it works. The link opened it again before, without your changes. ([1efd9cd])
- Rules that change a roll to a 6 are counted: the shrine tokens of Aspect Warriors and Incubi, which you give a unit under Wargear, the abilities of the Farseer, the Fluxmaster, the Infernal Master and Ûthar the Destined, and the enhancements Artisan and Pledge of Unholy Fortune. Cogitator uses the 6 where it's worth most, such as for the one shot of a melta gun that misses. ([c2caa66])
- The settings of a unit name the rules that could change its fight but aren't counted, such as the Nova Charge of a Riptide, so that you know what the result leaves out. ([e8dae5d])
- The full profile of a unit lists the abilities that count first, each with what Cogitator makes of it. Those that aren't counted come last, in a box of their own that starts with those that could change a fight. ([e8dae5d])
- Three rules that Wahapedia has reworded work again: Warp Rift Firepower of Obliterators, Accelerator Mandible of Canoptek Macrocytes, and Hammer Aflame of Grand Master Voldus, which was also offered for shooting. ([e8dae5d])
- More rules are counted: those of the Arkanyst Evaluator (Resource Transmutation), the Daemon Prince of Chaos (Prince of Darkness), the Incursor Squad (Divinator-class Auspexes), the Librarian in Phobos Armour (Soul Sight), the Locus (Bodyguard), Mortifiers (Anchorite Sarcophagus), The Visarch (Yvraine's Champion), Venomthropes (Foul Spores) and Vulkan He'stan (Seeker of the Unfound), and Kill Kommanda, an enhancement of the Taktikal Brigade. After the bombs of the Ares Gunship and the Burna-bommer, their shooting ignores cover, Skarbrand of the Chaos Daemons has more attacks once he's damaged, and Experimental Augmentations of the Creations of Bile can give +1 Toughness too. ([e8dae5d])
- On phones, the bar with the result no longer covers the links at the end of the page if you jump there, and it's there again if you jump back to the top. ([e8dae5d])
- For developers: the server plays out the fight of a link once and keeps its page until the next deployment. `docs/architecture.md` says how the app takes over from it. ([4d4a381])
- For developers: a link to a list has characters made from the names of its units and wargear, so that it still opens after an update. `docs/architecture.md` says what's in it. ([1efd9cd])
- For developers: a new workflow compares the rules of the units on the site with those of the day before, and fails if one of them does less, such as after Wahapedia has reworded it. `npm run compare-units` compares two files with units in the same way. ([e8dae5d])
- For developers: Next.js, Radix and the other libraries are up to date, so run `npm install` after you pull. TypeScript stays at version 6 for now. ([c89085d])

## 2026-12-28

- Best units, linked at the end of every page, shows which units of every army destroy a target with the fewest points, for 92 targets that you often meet, from Boyz to the Silent King. You can choose shooting or fighting and your army, and pressing a unit opens its fight. ([8ab7e73])
- The first result of a visit shows sooner, because what plays out the fights already loads while you choose the units. ([7038c6b])
- A link to a fight says that the fight is loading, instead of showing a blank page first. The fight is also there a little sooner, because the units now load together with the app. ([8ab7e73])
- A fight that couldn't be played out, because the connection was lost for example, is tried again with your next change. ([7038c6b])
- Cogitator opens faster on phones. The result of your last fight shows first, everything that it doesn't need loads after it, and the page answers to your touches sooner. ([b2c5976])
- On phones, the handles that move weapons, models and units, and the links at the end of every page, are easier to press. ([b2c5976])
- Saving a fight or a list to your account takes less time, because the server now runs next to its database, in Frankfurt. ([9fe4425])
- For developers: `npm run update-targets` works out the numbers of the Best units pages. A workflow does it every week and attaches them to a release, from where each build downloads them. ([8ab7e73])
- For developers: the weekly updates look every day whether there's data of this week, so if GitHub leaves out a run, the next day makes up for it. A new workflow uses the live site in a browser every day and fails if something doesn't work. ([18fb8b8])
- For developers: the browser tests find buttons that are too close to each other for a finger, and `docs/development.md` says how to measure how quickly the app opens. ([b2c5976])

## 2026-12-26

- Going back, with the button or a swipe on phones, closes the window or the menu that's open, or returns to the units and armies that you chose from, as far down the list as you were. Before, it left Cogitator. Going forward, or the cross next to the search, brings the fight back as you set it up. ([7698b0b])
- A fight that you open from Best attackers, or from two compared lists, leads back there, so that you can try the next one. ([7698b0b])
- Report a bug, the bug at the top of the page (in the menu on phones), opens a form on GitHub with the link to the fight on show filled in. ([31372f9])
- My lists comes first now, at the top of the page and in the menu on phones. ([31372f9])
- In My lists on phones, the buttons above a list's units no longer stick out of the window when the defender has a long name. ([8cf720a])
- A fight no longer asks you to add a weapon for a moment before its first result shows. ([1b2b18c])
- On phones, the question on the start page no longer makes the page wider than the screen when a unit's name has a very long word, such as Technoarcheologist. ([1b2b18c])
- On phones, the names below a chart have a line each when they're too long to fit next to each other, such as those of units with a character. ([1b2b18c])
- If Cogitator ever crashes, the page that says so has Report a bug too. It fills in what went wrong and the link to the fight, so that the crash can be found and fixed. ([40dc0fe])
- Install the app, in the menu on phones, puts Cogitator on the home screen. On Android, your browser asks you right away, and on iPhones the menu shows the two steps. ([40dc0fe])
- For developers: the icon for tabs is 17 kB instead of 107, a tenth of what a first visit downloads. ([40dc0fe])
- For developers: the browser tests that check that everything fits every screen use the longest names of real units, models, weapons and rules, which run out of room first. ([1b2b18c])
- For developers: `npm run update-units` checks the data before it saves any of it. If a table isn't complete, or there's far less of anything than before, it says what's wrong and the site stays as it is. The weekly update does the same before it deploys, so that GitHub sends an email. Reading the export takes 8 seconds instead of 18. ([1cebc17])

## 2026-12-25

- My lists, at the top of the page (in the menu on phones), shows your imported lists with their units. A unit goes into the fight as the attacker or the defender, a list's units can be ranked against the defender, and lists can be renamed, deleted or imported there. ([02cceb5])
- Best attackers also ranks the attackers that you saved for the army, the way that you saved them: with their weapons, rules, modifiers, stratagem and situation. They have a bookmark in the list, and choosing one opens it. ([7627601])
- Compare two imported lists: Against another list, in My lists, shows the three units that do the most to each unit of the other list, shooting or fighting, by the share of its wounds or by points. Pressing one opens the fight, and the lists can swap sides. ([5fb0ef1])
- Compared lists can be seen from both sides: next to Best attackers, a switch has Best targets, with the three units of the other list that each of your units does the most to, by points at first. ([0c387bb])
- Several units of a list can attack the same target together: the plus sign on each row of the compared lists picks them, a bar at the bottom shows how likely they are to destroy it, and all of them open as one fight. ([17ada20])
- The My lists window no longer slips up under its own edge. ([5fb0ef1])
- The full profile of a unit no longer slips up under its own edge on phones. ([e653e70])
- In Weapon results, the small print of each step, such as "67% of attacks", no longer runs into the next step on laptops. Where there's too little room, only the percentage shows. ([e653e70])
- New players can start with a fight that's already set up: See an example, on the start page, shows a Hellblaster Squad shooting at Khorne Berzerkers. ([e035961])
- On iPhones and iPads, Import a list can open .ros and .rosz files. Only .json and .txt files could be chosen there before. ([e21a17d])
- Safari, and every browser on iPhones and iPads, may delete what's saved in it after 7 days without a visit. The saved fights and My lists now say so there. What you save once you're signed in stays, and so does what you save in the app on your home screen. ([e21a17d])
- On an iPhone held sideways, the page no longer zooms in when you rename something or paste a list, and phones no longer correct names such as Nobz as you type them. ([e21a17d])
- Share also copies the link in older versions of Safari on Macs, instead of asking you to copy it. ([e21a17d])
- For developers: tests in a browser (`npm run test:browser`) use the app like players do, on a computer and on a phone, and check that every page and window fits eight sizes of screens. CI runs them too. ([e653e70])
- For developers: the tests in a browser also run in the engine of Safari, on a Mac and on an iPhone. ([e21a17d])

## 2026-12-24

- Imported army lists are kept in your account once you sign in, so they're on all your devices. Lists imported before move there, and one imported without a connection follows once there's one. ([94f69c3])
- A light page, with the cards a little darker than the page. It follows the device at first, and a switch with the sun and the moon at the top of the page changes between light and dark (in the menu on phones). The bar at the top of phones takes the colour of the page too. ([bf37eff])
- New colours for the weapons that people with any kind of colour blindness can tell apart. The chance of at least a result is always in the colour of the text, so it never looks like one of the weapons. ([bf37eff])
- On phones, a bar at the bottom of the screen shows the result while it's further down the page. Tapping it scrolls there. ([bf37eff])
- Each unit in Best attackers has a bar that shows how close it comes to the best one. ([bf37eff])
- On tablets, Swap sides and Share at the top of a fight show only their icons, which makes room for the switch between light and dark. ([bf37eff])
- On desktops, the figures of the result fill their row evenly, and unit names such as Khorne Berzerkers fit on one line. Under Chance per model, a name that would run into the next one drops the words that it shares with the one before, such as "Champion" after "Khorne Berzerkers", and phones show the chances above the models too. ([bf37eff])

## 2026-12-23

- For developers: the repository has a README with screenshots, the MIT license, a guide for contributors, a code of conduct, a security policy and forms for issues. ([902f79c])
- For developers: this changelog, in `CHANGELOG.md`. ([ade0f3c])
- A What's new page shows this changelog on the site, linked at the end of every page. ([4ad3fad])
- For developers: CI also runs Biome and the type check, `docs/architecture.md` explains how the parts fit together, and `npm run changelog` links these lines to their commits. ([4ad3fad])
- A new logo in the colours and font of the page: the name in narrow capitals over an indigo blade, also in link previews, and an indigo skull in an iron cog on phones and as the icon. ([fba53c7])

## 2026-12-22

- Import army lists: paste one from the official app, New Recruit or ListForge, open a .ros or .rosz file, or enter a Yellowscribe code. The list's units show above the armies, set up as in the list. ([37c0d17], [5ad0b8f])
- Best attackers can rank the units of an imported list, with their weapons, enhancements and characters as the list has them. ([60f736e])
- Imported units show their loadout in short lines, with an icon for ranged weapons, melee weapons, wargear, the enhancement and what couldn't be found. ([673a88d])
- The full profile no longer scrolls sideways on 320 px phones. ([2d6add8])
- For developers: the weekly check knows the new wording of three core rules, which doesn't change any fight. ([4959225])

## 2026-12-18

- Best attackers: a button under the defender lists the units of an army by how many points it takes to destroy it, each with the weapons that suit it best. Choosing one makes it the attacker. ([9a2255d], [7a3bbc6], [aa0cdbc], [956d1d0])
- Best attackers also ranks units together with their best character, such as "Aggressor Squad + Tor Garadon". ([9a1fedc])
- The How it works page explains how a fight is played out and how to read the result, and the start page says what the app is. ([ad02fe0])
- Full profiles name each ability, with a short description of our own for those that the app uses, instead of the text of the rules. ([32a369f])
- A model that can only make one of two swaps for the same weapon, such as the vengor launcher of a Desolation Sergeant, can take it once. ([25bdd83])

## 2026-12-17

- Several units can attack the same target, up to eight, each attacking what the ones before have left. ([1beb38d])
- The app works without a connection once it has been opened, and phones can install it. ([2aa1995])
- Saving, deleting, swapping sides and other changes show a toast with Undo. ([e20f331])
- Rows of lists show the pointer, and only the row under the mouse is highlighted. ([0ebcb47])
- Weapons from a "one of the following" list share its room, so a Dark Reaper Exarch with a tempest launcher can't take more launchers too. ([7f769a6])
- Removing a weapon no longer brings back one that the unit had given up entirely. ([6337470])

## 2026-12-16

- Attackers and defenders can be saved on their own, to test one defender against many attackers. ([0b94b4b])
- Fights follow the current core rules, such as Ignores Cover no longer cancelling Stealth, and a weekly check says when the core rules change. ([01b6b84])
- Engaged units shoot only with what the rules allow: pistols and Close-Quarters weapons, or everything but Blast weapons for Monsters and Vehicles. ([6166402])
- The full profile lists each weapon once, in the order of the datasheet. ([70fd58e])

## 2026-12-15

- Core stratagems: Command Re-roll, Epic Challenge, Explosives, Crushing Impact and Smokescreen. Allies only get the detachments and rules that they can have. ([240f5b0])
- Mortal wounds from abilities, enhancements and stratagems, with a row of their own in the results, and stratagems from earlier phases that last until the attacks. ([b67e4c4])
- Saved fights can be overwritten, and many small fixes to menus and phones. ([511a1c2])

## 2026-12-14

- Enhancements and upgrades, one per unit, with their points. ([b063a43])
- Army rules come with the unit, such as Dark Pacts, the Waaagh! and orders. ([ac43d5b])
- The settings of a unit are in cards that open and close, and a closed card says what's switched on. ([9d71f85])
- The chart of the chance per model lines up groups of any size. ([ab11803])

## 2026-12-11

- An i button opens the full profile of a unit or character. ([e87ada1])
- Detachments, whose rules work for the units with their keywords. ([7b0dd4a])
- Rules that re-roll one hit, wound or damage roll, such as Power of the Machine Spirit. ([ab49cd0])

## 2026-12-10

- Wargear, such as drones, shield generators and storm shields, which only changes the models that carry it. Weapons are swapped by whole choices, and Legends units are left out. ([006ea5b])
- Weapons that need a squad of some size are only offered at that size. ([83e8aed])

## 2026-12-09

- Players can delete their account, and there are pages about privacy and the terms of use. ([450be54])
- On phones, the top bar slides away while scrolling down, and the panels fold smoothly. ([0a3bc60])
- For developers: upgrades that fix every known vulnerability, then Next.js 16, TypeScript 6, Biome 2 and Node 26. ([ba845eb], [361b48e])

## 2026-12-08

- Sign in with Google or Discord, and save fights in the browser or in an account. ([2108247], [579b70e])
- Miracle dice, Fate dice and Damage 0 abilities, used where they make the biggest difference. ([a3c7506])
- Opening a shared link keeps the player's own fight, and a Back button brings it back. ([702ddc4])
- The site is easier to use on phones. ([56538f3])
- Shared links get previews in more apps. ([3742d90])

## 2026-12-07

- Share a link to a fight. Its preview shows who fights whom and how the fight usually ends. ([66a8d20], [004b73f])
- Each unit can use a stratagem of its army's detachments. ([e7848b0])
- A character keeps its weapons and stratagem when it joins a unit. ([34249d9])
- Saved fights get the latest rules of their datasheets. ([53fad72])
- A new logo and icon. ([59da2a3])
- A title, description and preview image for search engines and shared links. ([4ad0174])

## 2026-12-06

- Cogitator: pick an attacker and a defender from the catalogue, and see how the attack usually ends, with charts for each step and each weapon. ([e0d3e0c])
- Weapons are limited by the wargear options, so a Commander can take four. ([ea40aae])
- For developers: the unit data is downloaded when the site is deployed, and the site is deployed again every Monday. ([39ca071])

## November 2025 to January 2026

- The first version: a form for the attacker's weapons and the defender's statistics, played out on the server, with the mean, median, mode, minimum and maximum of each weapon's result. Tests run on every push to main. ([14 commits][first-version])

[84108d0]: https://github.com/adamuro/cogitator/commit/84108d0
[8f9a200]: https://github.com/adamuro/cogitator/commit/8f9a200
[aeab37a]: https://github.com/adamuro/cogitator/commit/aeab37a
[4d4a381]: https://github.com/adamuro/cogitator/commit/4d4a381
[1efd9cd]: https://github.com/adamuro/cogitator/commit/1efd9cd
[c2caa66]: https://github.com/adamuro/cogitator/commit/c2caa66
[e8dae5d]: https://github.com/adamuro/cogitator/commit/e8dae5d
[c89085d]: https://github.com/adamuro/cogitator/commit/c89085d
[8ab7e73]: https://github.com/adamuro/cogitator/commit/8ab7e73
[7038c6b]: https://github.com/adamuro/cogitator/commit/7038c6b
[b2c5976]: https://github.com/adamuro/cogitator/commit/b2c5976
[9fe4425]: https://github.com/adamuro/cogitator/commit/9fe4425
[18fb8b8]: https://github.com/adamuro/cogitator/commit/18fb8b8
[7698b0b]: https://github.com/adamuro/cogitator/commit/7698b0b
[31372f9]: https://github.com/adamuro/cogitator/commit/31372f9
[8cf720a]: https://github.com/adamuro/cogitator/commit/8cf720a
[1b2b18c]: https://github.com/adamuro/cogitator/commit/1b2b18c
[40dc0fe]: https://github.com/adamuro/cogitator/commit/40dc0fe
[1cebc17]: https://github.com/adamuro/cogitator/commit/1cebc17
[02cceb5]: https://github.com/adamuro/cogitator/commit/02cceb5
[7627601]: https://github.com/adamuro/cogitator/commit/7627601
[5fb0ef1]: https://github.com/adamuro/cogitator/commit/5fb0ef1
[0c387bb]: https://github.com/adamuro/cogitator/commit/0c387bb
[17ada20]: https://github.com/adamuro/cogitator/commit/17ada20
[e653e70]: https://github.com/adamuro/cogitator/commit/e653e70
[e035961]: https://github.com/adamuro/cogitator/commit/e035961
[e21a17d]: https://github.com/adamuro/cogitator/commit/e21a17d
[94f69c3]: https://github.com/adamuro/cogitator/commit/94f69c3
[bf37eff]: https://github.com/adamuro/cogitator/commit/bf37eff
[902f79c]: https://github.com/adamuro/cogitator/commit/902f79c
[ade0f3c]: https://github.com/adamuro/cogitator/commit/ade0f3c
[4ad3fad]: https://github.com/adamuro/cogitator/commit/4ad3fad
[fba53c7]: https://github.com/adamuro/cogitator/commit/fba53c7
[37c0d17]: https://github.com/adamuro/cogitator/commit/37c0d17
[5ad0b8f]: https://github.com/adamuro/cogitator/commit/5ad0b8f
[60f736e]: https://github.com/adamuro/cogitator/commit/60f736e
[673a88d]: https://github.com/adamuro/cogitator/commit/673a88d
[2d6add8]: https://github.com/adamuro/cogitator/commit/2d6add8
[4959225]: https://github.com/adamuro/cogitator/commit/4959225
[9a2255d]: https://github.com/adamuro/cogitator/commit/9a2255d
[7a3bbc6]: https://github.com/adamuro/cogitator/commit/7a3bbc6
[aa0cdbc]: https://github.com/adamuro/cogitator/commit/aa0cdbc
[956d1d0]: https://github.com/adamuro/cogitator/commit/956d1d0
[9a1fedc]: https://github.com/adamuro/cogitator/commit/9a1fedc
[ad02fe0]: https://github.com/adamuro/cogitator/commit/ad02fe0
[32a369f]: https://github.com/adamuro/cogitator/commit/32a369f
[25bdd83]: https://github.com/adamuro/cogitator/commit/25bdd83
[1beb38d]: https://github.com/adamuro/cogitator/commit/1beb38d
[2aa1995]: https://github.com/adamuro/cogitator/commit/2aa1995
[e20f331]: https://github.com/adamuro/cogitator/commit/e20f331
[0ebcb47]: https://github.com/adamuro/cogitator/commit/0ebcb47
[7f769a6]: https://github.com/adamuro/cogitator/commit/7f769a6
[6337470]: https://github.com/adamuro/cogitator/commit/6337470
[0b94b4b]: https://github.com/adamuro/cogitator/commit/0b94b4b
[01b6b84]: https://github.com/adamuro/cogitator/commit/01b6b84
[6166402]: https://github.com/adamuro/cogitator/commit/6166402
[70fd58e]: https://github.com/adamuro/cogitator/commit/70fd58e
[240f5b0]: https://github.com/adamuro/cogitator/commit/240f5b0
[b67e4c4]: https://github.com/adamuro/cogitator/commit/b67e4c4
[511a1c2]: https://github.com/adamuro/cogitator/commit/511a1c2
[b063a43]: https://github.com/adamuro/cogitator/commit/b063a43
[ac43d5b]: https://github.com/adamuro/cogitator/commit/ac43d5b
[9d71f85]: https://github.com/adamuro/cogitator/commit/9d71f85
[ab11803]: https://github.com/adamuro/cogitator/commit/ab11803
[e87ada1]: https://github.com/adamuro/cogitator/commit/e87ada1
[7b0dd4a]: https://github.com/adamuro/cogitator/commit/7b0dd4a
[ab49cd0]: https://github.com/adamuro/cogitator/commit/ab49cd0
[006ea5b]: https://github.com/adamuro/cogitator/commit/006ea5b
[83e8aed]: https://github.com/adamuro/cogitator/commit/83e8aed
[450be54]: https://github.com/adamuro/cogitator/commit/450be54
[0a3bc60]: https://github.com/adamuro/cogitator/commit/0a3bc60
[ba845eb]: https://github.com/adamuro/cogitator/commit/ba845eb
[361b48e]: https://github.com/adamuro/cogitator/commit/361b48e
[2108247]: https://github.com/adamuro/cogitator/commit/2108247
[579b70e]: https://github.com/adamuro/cogitator/commit/579b70e
[a3c7506]: https://github.com/adamuro/cogitator/commit/a3c7506
[702ddc4]: https://github.com/adamuro/cogitator/commit/702ddc4
[56538f3]: https://github.com/adamuro/cogitator/commit/56538f3
[3742d90]: https://github.com/adamuro/cogitator/commit/3742d90
[66a8d20]: https://github.com/adamuro/cogitator/commit/66a8d20
[004b73f]: https://github.com/adamuro/cogitator/commit/004b73f
[e7848b0]: https://github.com/adamuro/cogitator/commit/e7848b0
[34249d9]: https://github.com/adamuro/cogitator/commit/34249d9
[53fad72]: https://github.com/adamuro/cogitator/commit/53fad72
[59da2a3]: https://github.com/adamuro/cogitator/commit/59da2a3
[4ad0174]: https://github.com/adamuro/cogitator/commit/4ad0174
[e0d3e0c]: https://github.com/adamuro/cogitator/commit/e0d3e0c
[ea40aae]: https://github.com/adamuro/cogitator/commit/ea40aae
[39ca071]: https://github.com/adamuro/cogitator/commit/39ca071
[first-version]: https://github.com/adamuro/cogitator/commits/8381952
