import { type Dice, fixed, isDice, parseDice } from "./dice";
import type { Condition } from "./effects";
import type { AttackingWeapon } from "./types";

/** Weapon abilities that change the result of an attack. */
const SIMULATED_KEYWORDS = [
	"ANTI",
	"BLAST",
	"CLEAVE",
	"CLOSE-QUARTERS",
	"CONVERSION",
	"DEVASTATING WOUNDS",
	"HAZARDOUS",
	"HEAVY",
	"IGNORES COVER",
	"INDIRECT FIRE",
	"LANCE",
	"LETHAL HITS",
	"MELTA",
	"PRECISION",
	"PSYCHIC",
	"RAPID FIRE",
	"SUSTAINED HITS",
	"TORRENT",
	"TWIN-LINKED",
] as const;

/** Weapon abilities that decide when a weapon can be used, not how it attacks. */
const USAGE_KEYWORDS = ["ASSAULT", "EXTRA ATTACKS", "ONE SHOT"] as const;

export type KeywordName =
	| (typeof SIMULATED_KEYWORDS)[number]
	| (typeof USAGE_KEYWORDS)[number];

export interface Keyword {
	name: KeywordName;
	/** The X in abilities such as Rapid Fire X. */
	value: Dice;
	/** The unmodified roll needed for Anti-X. */
	roll?: number;
	/** The keywords the target needs, such as "INFANTRY" or "NON-MONSTER/VEHICLE". */
	target?: string;
}

const KEYWORD_NAMES: readonly KeywordName[] = [
	...SIMULATED_KEYWORDS,
	...USAGE_KEYWORDS,
];

/** Reads a weapon ability as it's written on a datasheet. Returns null if it isn't known. */
export function parseKeyword(text: string): Keyword | null {
	const keyword = text.trim().toUpperCase();

	const anti = keyword.match(/^ANTI-(.+) ([2-6])\+$/);
	if (anti) {
		return {
			name: "ANTI",
			value: fixed(0),
			roll: Number(anti[2]),
			target: anti[1],
		};
	}

	const [ability = "", target] = keyword.split(/:\s*/);
	// Pistol was renamed to Close-Quarters in 11th edition.
	if (ability === "PISTOL") return { name: "CLOSE-QUARTERS", value: fixed(0) };

	const name = KEYWORD_NAMES.find(
		(known) => ability === known || ability.startsWith(`${known} `),
	);
	if (!name || name === "ANTI") return null;

	const value = ability.slice(name.length).trim();
	if (value && !isDice(value)) return null;

	return { name, value: value ? parseDice(value) : fixed(1), target };
}

/** Checks an ability, whatever its value is and no matter whether the weapon always has it. */
export function hasAbility(
	weapon: AttackingWeapon,
	ability: KeywordName,
): boolean {
	const isIt = (text: string) => parseKeyword(text)?.name === ability;
	const effects = weapon.effects.filter(
		({ when }) =>
			// What makes a weapon psychic can't depend on whether it is.
			(ability !== "PSYCHIC" || when?.psychic === undefined) &&
			fitsWeapon(weapon, when),
	);
	const isLost = effects.some(
		(effect) => effect.type === "lostKeyword" && isIt(effect.value),
	);
	return (
		!isLost &&
		(weapon.profile.keywords.some(isIt) ||
			effects.some((effect) => effect.type === "keyword" && isIt(effect.value)))
	);
}

/** Checks the part of a condition that's about the weapon, whatever it attacks. */
export function fitsWeapon(
	weapon: AttackingWeapon,
	{ attack, weapon: kinds, psychic }: Condition = {},
): boolean {
	return (
		(!attack || attack === weapon.type) &&
		(!kinds || isOfKind(weapon, kinds)) &&
		(psychic === undefined || psychic === hasAbility(weapon, "PSYCHIC"))
	);
}

/**
 * Whether a weapon has one of the abilities in "MELTA/TORRENT" of its own, whatever their values, or none of those in
 * "NON-ONE SHOT".
 */
function isOfKind({ profile }: AttackingWeapon, kinds: string): boolean {
	const own: string[] = profile.keywords.flatMap(
		(text) => parseKeyword(text)?.name ?? [],
	);
	return matchesKeywords(kinds, own);
}

/** Whether an ability changes the result of an attack. */
export function isSimulated(keyword: Keyword | null): boolean {
	return SIMULATED_KEYWORDS.some((name) => name === keyword?.name);
}

/** Checks keywords such as "INFANTRY", "MONSTER/VEHICLE" or "NON-MONSTER/VEHICLE". */
export function matchesKeywords(
	expression: string,
	keywords: readonly string[],
): boolean {
	const excluded = expression.startsWith("NON-");
	const options = (excluded ? expression.slice(4) : expression).split("/");
	return options.some((option) => keywords.includes(option)) !== excluded;
}
