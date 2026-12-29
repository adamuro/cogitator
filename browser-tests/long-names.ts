/**
 * The longest names that real units, models, weapons and rules had in December 2026, by the names in the tests that
 * they stand in for.
 */
const LONGEST_NAMES: Record<string, string> = {
	// Units with the characters that join them, which together have the longest names of any.
	"Hellblaster Squad": "Aquilon Terminators with Solarite Power Gauntlets",
	Captain: "Shield-Captain in Allarus Terminator Armour",
	Nobz: "Tzaangor Enlightened with Fatecaster Greatbows",
	Warboss: "Exalted Sorcerer on Disc of Tzeentch",
	"Khorne Berzerkers": "Ironkin Steeljacks with Heavy Volkanite Disintegrators",
	// The longest word, which can't take several lines.
	"Redemptor Dreadnought": "Technoarcheologist",

	Hellblaster:
		"Deathwatch Veteran with Deathwatch Marksman Bolt Carbine, Special-issue Bolt Pistol and Knives and Fists",
	Nob: "Kill Team Infiltrator with Deathwatch Occulus Bolt Carbine, Bolt Pistol and Paired Combat Blades",

	"Plasma incinerator": "Twin airbursting fragmentation projector",
	"Onslaught gatling cannon": "Transdimensional isolator",
	"Big choppa": "Bone cleaver, lash whip and rending claws",

	"Gladius Task Force": "Ordo Hereticus Purgation Force",
	"Firestorm Assault Force": "Veiled Blade Elimination Force",
	"Fire Discipline": "Standard of the Emperor Ascendant",
	"Storm of Fire": "Protocol of the Conquering Tyrant",
	"Trial by Fire": "Triptych of the Macharian Crusade",
	"Spare Cells": "Death Visions of Sanguinius",
	"Deep Strike":
		"Horrors Are Pink. Horrors Are Blue. Whereonce There Was One, Now There Are Two.",
};

/** Any of the names. A longer one comes before those that it starts with. */
const NAMES = new RegExp(
	`\\b(${Object.keys(LONGEST_NAMES)
		.sort((a, b) => b.length - a.length)
		.join("|")})\\b`,
	"g",
);

/** Puts the longest names in the place of those in a text, such as a list, or units as JSON. */
export function lengthen(text: string): string {
	return text.replace(NAMES, (name) => LONGEST_NAMES[name] ?? name);
}
