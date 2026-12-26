import type {
	Addition,
	Amount,
	ModelProfile,
	Weapon,
	WeaponLimit,
} from "../types";
import type { Row } from "./tables";
import { findNames, normaliseName, toPlainText } from "./text";

const NUMBERS: Record<string, number> = {
	a: 1,
	an: 1,
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10,
};
const NUMBER = `(\\d+|${Object.keys(NUMBERS).join("|")})`;

/**
 * Reads texts such as "This model's bolt pistol can be replaced with 1 plasma pistol." or "If this model is equipped
 * with 1 psychic gifts, its melee weapon can be replaced with 1 force weapon."
 */
export const SWAP =
	/(?:(?:have|has) (?:their|its|his|her) |replace (?:their|its|his|her) |, (?:their|its|his|her) |s?' ?s? )(.+?) (?:(?:can (?:each )?be )?replaced )?with (.+)/;
/**
 * Reads the headings of lists of options that they're a condition of, such as "If this unit contains 10 models:"
 * or "For every 5 models in this unit:".
 */
const CONDITION =
	/^(?:if (?:this|the) unit contains .+? models?|for every \w+ models?(?: in (?:this|the) unit)?):$/i;
/** Reads texts such as "This model can be equipped with up to two of the following". */
const ADDITION = /^(.*?) can (?:each )?(?:be equipped with|have)\b:? ?(.*)$/;

/** Something that models can take, such as "1 plasma gun", as one of the choices of an option. */
export interface Item {
	name: string;
	count: number;
	/** The footnote that it refers to, by its number of stars. */
	stars: number;
	/** Set if the text says that a model can't have two of it. */
	unique: boolean;
}

/** A wargear option, which lets some models give up weapons for others, or take more of them. */
export interface WargearOption {
	/** Other texts, such as "Chaplain Cassius is equipped with: ...", only describe the unit. */
	kind: "swap" | "addition" | "other";
	/** The weapons that the models give up, as written. Empty if they don't give up anything. */
	given: string;
	/** Each choice can have several items, such as "1 incinerator and 1 close combat weapon". */
	choices: Item[][];
	/** Each choice as it's written, which keeps names with an "and" in them, such as "knives and fists", whole. */
	texts: string[];
	/** How many models can take the option. Null if the text doesn't say in a way that's understood. */
	takers: Amount | null;
	/** How many choices each of those models makes, such as 3 in "up to three of the following". */
	picks: number;
	/**
	 * How many of the choices of a list each of the models can make in all, if the text says, such as 1 in "one of the
	 * following" or 3 in "1 deff rolla and three of the following".
	 */
	chooses?: number;
	/** Whether a model can make the same choice more than once. */
	repeats: boolean;
	/** Whether the unit can make each choice only once, as in "(duplicates are not allowed)". */
	oncePerUnit: boolean;
	/** The footnote that the whole option refers to, by its number of stars. */
	stars: number;
	/**
	 * What an option that isn't understood otherwise seems to swap, such as one with a list of swaps, read
	 * loosely: what the first swap gives up, and everything that's written after it.
	 */
	loose?: { given: string; taken: string };
}

/** What a footnote such as "* This model cannot have duplicates of these pieces of wargear." means. */
export interface Footnote {
	/** Set if a model can't have two of the same weapon. */
	unique?: boolean;
	/** The most of each weapon that the whole unit can take. */
	max?: Amount[];
	/** The most weapons that each model can have, of one type if it says so. */
	most?: { count: number; type?: Weapon["type"] };
}

/** Reads the wargear options of a datasheet, and its footnotes by their number of stars. */
export function parseOptions(
	rows: Row<"Datasheets_options">[],
	models: ModelProfile[],
) {
	const options: WargearOption[] = [];
	const footnotes = new Map<number, Footnote>();
	for (const { description = "", button } of rows) {
		const text = toPlainText(description);
		const stars = text.match(/^\*+/)?.[0].length;
		if (stars || button === "*") {
			const footnote = readFootnote(text);
			if (footnote) footnotes.set(stars ?? 1, footnote);
			continue;
		}
		options.push(...parseOption(description, models));
	}
	return { options, footnotes, models };
}

function parseOption(html: string, models: ModelProfile[]): WargearOption[] {
	const [head = "", list] = html.split(/<ul[^>]*>/i);
	const text = toPlainText(head);
	// "If this unit contains 10 models:" or "For every 5 models in this unit:" is about each option of its list.
	if (list && CONDITION.test(text)) {
		return list
			.split(/<li[^>]*>/i)
			.slice(1)
			.flatMap((item) => parseOption(`${text} ${item}`, models));
	}
	// "... replaced with 1 combi-weapon, or can be equipped with one of the following" offers two things.
	const either = text.match(
		/^(.+?) (can (?:each )?have .+? replaced with .+?), or (can (?:each )?be equipped with.*)$/,
	);
	if (either) {
		const [, subject, swap, addition] = either;
		return [
			...parseOption(`${subject} ${swap}`, models),
			...parseOption(
				`${subject} ${addition}${list ? `<ul>${list}` : ""}`,
				models,
			),
		];
	}
	// "If this unit's Exarch is equipped with..." doesn't replace anything.
	const swap = /replace/i.test(text) ? text.match(SWAP) : null;
	const addition = swap ? null : text.match(ADDITION);
	const subject = swap
		? text.slice(0, swap.index).replace(/ can (?:each )?$/, "")
		: (addition?.[1] ?? "");
	// Later sentences, such as "This model's boltgun cannot be replaced.", only add conditions.
	const offer = (swap?.[2] ?? addition?.[2] ?? text).replace(/\. .*$/, "");

	const picks = offer.match(
		new RegExp(`up to ${NUMBER} of the following`, "i"),
	);
	const chooses = offer.match(
		new RegExp(`\\b(?:up to )?${NUMBER} of the following`, "i"),
	);
	const isList = /of the following/i.test(offer);
	const entries = list
		? list
				.split(/<li[^>]*>/i)
				.slice(1)
				.map(toPlainText)
		: isList
			? offer.replace(/^.*?following\**:? ?/i, "").split(/, | or /)
			: [offer.replace(/^up to /i, "")];
	// "1 shuriken pistol and one of the following" comes with every choice.
	const lead =
		offer.match(/^(.+?),? and (?:one|up to \w+) of the following/i)?.[1] ?? "";
	const common = parseChoice(lead);
	const kind = swap ? "swap" : addition ? "addition" : "other";
	const loose = kind === "other" ? toPlainText(html).match(SWAP) : null;

	return [
		{
			kind,
			given: swap?.[1] ?? "",
			choices: entries
				.filter(Boolean)
				.map((entry) => [...common, ...parseChoice(entry)]),
			texts: entries
				.filter(Boolean)
				.map((entry) => (lead ? `${lead} and ${entry}` : entry)),
			takers: swap || addition ? parseTakers(subject, models) : null,
			picks: picks ? readNumber(picks[1]) : 1,
			...(chooses && { chooses: readNumber(chooses[1]) }),
			repeats: !/cannot take duplicates/i.test(offer),
			oncePerUnit: /duplicates are not allowed/i.test(offer),
			stars: offer.match(/(\*+):?(?: |$)/)?.[1]?.length ?? 0,
			...(loose && { loose: { given: loose[1] ?? "", taken: loose[2] ?? "" } }),
		},
	];
}

/** Reads a choice such as "1 hot-shot lasgun, 1 hot-shot laspistol and 1 medi-pack". */
function parseChoice(choice: string): Item[] {
	const unique = /cannot (?:take|have) duplicates/i.test(choice);
	return choice
		.replace(/\[.*?\]|\(.*?\)/g, "")
		.split(/,? and |, /)
		.flatMap((part) => {
			const match = part
				.trim()
				.replace(/\.$/, "")
				.match(new RegExp(`^(?:${NUMBER} )?(.+?) ?(\\**)$`, "i"));
			if (!match?.[2]) return [];
			return {
				name: match[2],
				count: match[1] ? readNumber(match[1]) : 1,
				stars: match[3]?.length ?? 0,
				unique,
			};
		});
}

/** Reads who can take an option, such as "This model" or "For every 5 models in this unit, 1 model". */
function parseTakers(subject: string, models: ModelProfile[]): Amount | null {
	const text = subject.trim();
	// "If this unit contains 10 models, 1 model" is only for units of that size.
	const size = text.match(
		new RegExp(
			`^if (?:this|the) unit contains (only )?${NUMBER} (or (?:more|fewer|less) )?models?[,:] `,
			"i",
		),
	);
	if (size) {
		const count = readNumber(size[2]);
		const range = size[1]
			? { min: count, max: count }
			: /fewer|less/i.test(size[3] ?? "")
				? { max: count }
				: { min: count };
		const takers = parseTakers(text.slice(size[0].length), models);
		return takers && { ...takers, size: range };
	}

	const every = text.match(
		new RegExp(
			`^for every ${NUMBER} models?(?: in (?:this|the) unit)?[,:] (?:(?:up to )?${NUMBER}\\b)?`,
			"i",
		),
	);
	if (every) {
		const per = readNumber(every[1]);
		const count = every[2] ? readNumber(every[2]) : 1;
		// "For every 5 models in this unit, 1 Gunner" is only for one kind of model.
		const names = models.map(({ name }) => name);
		const [named, ...others] = findNames(text.slice(every[0].length), names);
		return named && others.length === 0
			? { count, per, model: names.indexOf(named) }
			: { count, per };
	}

	// "If this model is equipped with a deff rolla, it can..." is about the model itself, and "If the Acothyst is
	// not equipped with a power weapon, its torturer's tool..." about the Acothyst.
	const rest = text
		.replace(/^if .+?, /i, "")
		.replace(/^if (?:the )?(.+?) (?:is|are|has|have)\b.*$/i, "$1");
	if (/^(?:this|that) (?:model|unit)$|^it$/i.test(rest)) return { count: 1 };
	if (
		/^(?:any number of|every|all|each)(?: of the)? models?(?: in (?:this|the) unit)?$/i.test(
			rest,
		)
	) {
		return { count: 1, per: 1 };
	}

	const counted = rest.match(new RegExp(`^(?:up to )?${NUMBER} `, "i"));
	if (counted?.[1]) return { count: readNumber(counted[1]) };

	// "Any number of Nob models", or "The Intercessor Sergeant".
	const names = models.map(({ name }) => name);
	const [named, ...others] = findNames(rest, names);
	if (named && others.length === 0) {
		return { count: 1, model: names.indexOf(named) };
	}
	return /^any number of /i.test(rest) ? { count: 1, per: 1 } : null;
}

function readFootnote(text: string): Footnote | null {
	if (/per unit/i.test(text)) {
		const larger = text.match(/contains (\d+) models/i)?.[1];
		if (/more than once/i.test(text)) {
			return {
				max: [{ count: 1 }, ...(larger ? [{ count: 1, per: +larger }] : [])],
			};
		}
		if (/more than twice/i.test(text)) return { max: [{ count: 2 }] };
	}

	const perModels = text.match(/maximum of (\d+) per (\d+) models/i);
	if (perModels) {
		return {
			max: [{ count: Number(perModels[1]), per: Number(perModels[2]) }],
		};
	}

	const most = text.match(/more than (\d+) (ranged |melee )?weapons/i);
	if (most) {
		const type = most[2]?.trim() as Weapon["type"] | undefined;
		return { most: { count: Number(most[1]), ...(type && { type }) } };
	}

	return /duplicates|maximum 1 per model|more than (?:one|1)\b|only take one/i.test(
		text,
	)
		? { unique: true }
		: null;
}

export function readNumber(text = "1"): number {
	return NUMBERS[text.toLowerCase()] ?? (Number.parseInt(text, 10) || 1);
}

type WeaponName = Pick<Weapon, "name" | "type">;
/** A weapon of the datasheet, with how many each model uses by default if that's known. */
type OptionWeapon = WeaponName & Partial<Pick<Weapon, "used" | "carried">>;

/**
 * Returns how many more of a weapon the options allow, or nothing if that isn't clear: when an option
 * that offers it can't be read, or when nothing offers it and nobody has it. Options that offer it among other
 * weapons to choose between, such as "one of the following", also say how many of those they allow together.
 */
export function getLimit(
	weapon: WeaponName,
	weapons: OptionWeapon[],
	{ options, footnotes, models }: ReturnType<typeof parseOptions>,
	isCarried: boolean,
): WeaponLimit | undefined {
	const offers = options.flatMap((option, index) => {
		const choices = option.choices.map((choice) =>
			choice.filter((item) => isItem(item, weapon, weapons)),
		);
		const most = Math.max(0, ...choices.map(countItems));
		return most > 0 ? { option, index, most, items: choices.flat() } : [];
	});
	if (offers.length === 0 && !isCarried) return undefined;
	if (offers.some(({ option }) => option.kind === "other" || !option.takers)) {
		return undefined;
	}

	const notes = offers.flatMap(({ option, items }) =>
		items.flatMap((item) => footnotes.get(item.stars || option.stars) ?? []),
	);
	const unique =
		notes.some((note) => note.unique) ||
		offers.some(({ items }) => items.some((item) => item.unique));
	const max = notes.find((note) => note.max)?.max;
	const getAmount = ({ option, most, items }: (typeof offers)[number]) => {
		if (!option.takers) return null;
		// Each choice can only be made once, whoever makes it.
		if (option.oncePerUnit) return { count: countItems(items) };
		const picks = option.repeats && !unique ? option.picks : 1;
		return scale(option.takers, most * picks);
	};
	const isRepeat = (offer: (typeof offers)[number], other: typeof offer) =>
		isSameModel(offer.option, other.option, models) &&
		(unique || isSamePlace(offer.option, other.option, options, weapons));
	const offered = offers.flatMap((offer, index) => {
		const amount = getAmount(offer);
		if (!amount) return [];
		// Of the offers that a model can't use together, the largest counts.
		const repeats = offers.filter(
			(other) => other === offer || isRepeat(offer, other),
		);
		const counts = repeats.map((other) => getAmount(other)?.count ?? 0);
		const largest = counts.indexOf(Math.max(...counts));
		return repeats[largest] === offers[index] ? amount : [];
	});
	const shared = offers.flatMap((offer) => {
		const { option, index } = offer;
		const amount = getAmount(offer);
		if (!amount || !option.takers || option.chooses === undefined) return [];
		const rivals = getRivals(option, weapons);
		if (!rivals.some(({ name }) => name === weapon.name)) return [];
		// A choice such as "2 heavy bolters" gives two of them.
		const most = Math.max(...rivals.map(({ most }) => most));
		const room = scale(option.takers, option.chooses * most);
		return { option: index, amount, room };
	});
	return {
		offered,
		...(max && { max }),
		...(unique && { unique: true }),
		...(shared.length > 0 && { shared }),
	};
}

/**
 * Returns the weapons that the models choose between with an option, such as those of "one of the following", with
 * the most of each that a choice gives. No choice gives two of them, so a model that takes one of them uses up a
 * choice for it. Weapons that every choice gives, such as the shuriken pistol of "1 shuriken pistol and one of the
 * following", don't tell the choices apart. Of those that a choice gives together, such as a storm bolter and a
 * cyclone missile launcher, the one that the models don't have yet counts, or else the one that fewer choices give.
 * None count if there aren't several.
 */
function getRivals(
	option: WargearOption,
	weapons: OptionWeapon[],
): { name: string; most: number }[] {
	const names = [...new Set(weapons.map(({ name }) => name))];
	const choices = option.choices
		.map((choice) => {
			const counts = new Map<string, number>();
			for (const item of choice) {
				for (const name of findNames(item.name, names)) {
					counts.set(name, (counts.get(name) ?? 0) + item.count);
				}
			}
			return counts;
		})
		.filter((counts) => counts.size > 0);
	const countChoices = (name: string) =>
		choices.filter((counts) => counts.has(name)).length;
	const isHeld = (name: string) =>
		weapons.some(
			({ name: other, used = [] }) => other === name && used.some(Boolean),
		);
	const isTogether = (name: string, other: string) =>
		choices.some((counts) => counts.has(name) && counts.has(other));

	const rivals: string[] = [];
	for (const counts of choices) {
		const rival = [...counts.keys()]
			.filter((name) => countChoices(name) < choices.length)
			.sort(
				(a, b) =>
					Number(isHeld(a)) - Number(isHeld(b)) ||
					countChoices(a) - countChoices(b),
			)
			.find(
				(name) =>
					!rivals.includes(name) &&
					rivals.every((other) => !isTogether(name, other)),
			);
		if (rival) rivals.push(rival);
	}
	if (rivals.length < 2) return [];
	return rivals.map((name) => ({
		name,
		most: Math.max(...choices.map((counts) => counts.get(name) ?? 0)),
	}));
}

/**
 * Whether two options are for the same models, each of which can take both: models of one kind, such as "The
 * Intercessor Sergeant", or the only model of a unit.
 */
function isSameModel(
	{ takers }: WargearOption,
	{ takers: others }: WargearOption,
	models: ModelProfile[],
): boolean {
	if (!takers || !others || takers.per !== undefined) return false;
	const isEach =
		takers.model !== undefined ||
		(models.length === 1 && models[0]?.maxCount === 1);
	const key = ({ count, model, size }: Amount) =>
		JSON.stringify([count, model, size?.min, size?.max]);
	return isEach && others.per === undefined && key(takers) === key(others);
}

/**
 * Whether two swaps give up what a model holds in the same place, so that it can only make one of them: the same
 * weapon, if it has just one, or a weapon that it can only have in place of the other, such as a superkrak rocket
 * launcher that it takes instead of its superfrag rocket launcher. Weapons that it has from the start, such as the
 * guns on the two arms of a walker, are held in places of their own.
 */
function isSamePlace(
	option: WargearOption,
	other: WargearOption,
	options: WargearOption[],
	weapons: OptionWeapon[],
): boolean {
	if (option.kind !== "swap" || other.kind !== "swap") return false;
	const names = [...new Set(weapons.map(({ name }) => name))];
	const model = option.takers?.model ?? 0;
	const getHeld = (name: string) =>
		Math.max(
			0,
			...weapons
				.filter((weapon) => weapon.name === name)
				.map(({ used = [], carried = [] }) =>
					Math.max(used[model] ?? 0, carried[model] ?? 0),
				),
		);
	const given = findNames(option.given, names);
	const otherGiven = findNames(other.given, names);
	if (given.some((name) => otherGiven.includes(name) && getHeld(name) <= 1)) {
		return true;
	}

	const isInPlaceOf = (taken: string[], replaced: string[]) =>
		taken.length > 0 &&
		taken.every((name) => getHeld(name) === 0) &&
		options.every(({ kind, given: text, choices }) => {
			const isTaken = choices
				.flat()
				.some((item) =>
					findNames(item.name, names).some((name) => taken.includes(name)),
				);
			return (
				!isTaken ||
				(kind === "swap" &&
					findNames(text, names).some((name) => replaced.includes(name)))
			);
		});
	return isInPlaceOf(otherGiven, given) || isInPlaceOf(given, otherGiven);
}

/**
 * Returns the options that give models more weapons of this type than they give up, such as "This
 * model can be equipped with up to three of the following", together with how many they give.
 */
export function getAdditions(
	weapon: WeaponName,
	weapons: CarriedWeapon[],
	{ options, footnotes }: ReturnType<typeof parseOptions>,
): Addition[] {
	const names = weapons.map(({ name }) => name);
	const isSameType = (name: string) =>
		weapons.some((other) => other.name === name && other.type === weapon.type);

	return options.flatMap((option, index) => {
		const isOffered = option.choices.some((choice) =>
			choice.some((item) => isItem(item, weapon, weapons)),
		);
		if (option.kind === "other" || !isOffered) return [];

		// How many weapons of this type each choice gives, and how many the models give up for them. If they
		// give up one weapon or another, it can be the one of another type.
		const sizes = option.texts.map(
			(text) => findItems(text, names).filter(isSameType).length,
		);
		const given = Math.min(
			...getAlternatives(option.given, names).map(
				(alternative) => alternative.filter(isSameType).length,
			),
		);
		const extra = Math.max(...sizes) - given;
		if (extra <= 0) return [];

		const choices = sizes.filter((size) => size > 0).length;
		const picks = option.repeats
			? option.picks
			: Math.min(option.picks, choices);
		// Without knowing who can take it, every model might.
		const takers = option.takers ?? { count: 1, per: 1 };
		const room = getRoom(weapon, weapons, takers, footnotes.get(option.stars));
		const amount = Math.min(extra * picks, room);
		return amount > 0 ? { option: index, amount: scale(takers, amount) } : [];
	});
}

/** What one choice of an option does with one of the weapons that it gives. */
export interface ChoiceSwap {
	/** The option, by its place in the list. */
	option: number;
	/** The weapons of the same type that the models give up for it. */
	replaces: string[];
	/**
	 * Weapons of another type that the models give up with the choice, which it gives nothing in place of, such
	 * as the kustom shoota in "Kustom Krumpa and Kustom Shoota replaced with 1 Big Choppa". The first weapon of
	 * the choice takes care of them.
	 */
	others: string[];
	/** The other weapons that the choice gives with it. */
	comesWith: string[];
	/** Those of them that take the place of weapons that the models give up, rather than being extra. */
	inPlace: string[];
	/**
	 * Set if the choice gives more weapons of its type than the models give up, and this is one of the extra ones,
	 * such as a second weapon. It uses the room that the option adds.
	 */
	isAdded: boolean;
}

/**
 * Returns what each choice that gives a weapon does with it. In each type of weapon, the weapons that a choice
 * gives take the places of those that the models give up, and any more are added. Weapons that the models give
 * up and get back, like the storm bolter in "1 cyclone missile launcher and 1 storm bolter", only stay. Options
 * that aren't understood otherwise are read loosely: everything that they give replaces what they give up.
 */
export function getChoiceSwaps(
	weapon: WeaponName,
	weapons: WeaponName[],
	{ options }: ReturnType<typeof parseOptions>,
): ChoiceSwap[] {
	const names = [...new Set(weapons.map(({ name }) => name))];
	const ofType = (list: string[], type: Weapon["type"]) =>
		list.filter((name) =>
			weapons.some((other) => other.name === name && other.type === type),
		);

	return options.flatMap((option, index) => {
		if (option.kind === "other") {
			const { given = "", taken = "" } = option.loose ?? {};
			if (!findNames(taken, names).includes(weapon.name)) return [];
			const replaces = ofType(findNames(given, names), weapon.type).filter(
				(name) => name !== weapon.name,
			);
			if (replaces.length === 0) return [];
			return {
				option: index,
				replaces,
				others: [],
				comesWith: [],
				inPlace: [],
				isAdded: false,
			};
		}

		const alternatives = getAlternatives(option.given, names);
		return option.texts.flatMap((text) => {
			const taken = findItems(text, names);
			return alternatives.flatMap((given) => {
				const gives = without(given, taken);
				const takes = without(taken, given);
				if (!takes.includes(weapon.name)) return [];

				// A choice such as "2 heavy bolters" for one weapon can replace it and add one more.
				const replaced = ofType(gives, weapon.type);
				const own = ofType(takes, weapon.type);
				const isAdded = own.lastIndexOf(weapon.name) >= replaced.length;
				const types = new Set(
					weapons
						.filter(({ name }) => takes.includes(name))
						.map(({ type }) => type),
				);
				const others = gives.filter(
					(name) =>
						!weapons.some(
							(other) => other.name === name && types.has(other.type),
						),
				);
				const companions = [
					...new Set(takes.filter((name) => name !== weapon.name)),
				];
				const isInPlace = (name: string) => {
					const type = weapons.find((other) => other.name === name)?.type;
					if (!type) return false;
					return (
						ofType(takes, type).lastIndexOf(name) < ofType(gives, type).length
					);
				};
				return {
					option: index,
					replaces:
						own.indexOf(weapon.name) < replaced.length
							? [...new Set(replaced)]
							: [],
					others: takes[0] === weapon.name ? [...new Set(others)] : [],
					comesWith: companions,
					inPlace: companions.filter(isInPlace),
					isAdded,
				};
			});
		});
	});
}

/**
 * Finds the weapons that a text such as "2 shieldbreaker missile launchers and twin siegebreaker cannon"
 * mentions, in its order, once for each of them that it gives. Longer names win, as findNames() does.
 */
export function findItems(text: string, names: string[]): string[] {
	// Something before the text keeps the number at its start.
	let words = ` ${normaliseName(`- ${text}`)} `;
	const found: { name: string; place: number; count: number }[] = [];
	for (const name of [...names].sort((a, b) => b.length - a.length)) {
		const mention = ` ${normaliseName(name)} `;
		const place = words.indexOf(mention);
		if (place < 0) continue;

		const count = words
			.slice(0, place + 1)
			.match(new RegExp(` ${NUMBER} $`))?.[1];
		found.push({ name, place, count: readNumber(count) });
		// The same length keeps the places of the others.
		words = words.replaceAll(mention, ` ${"|".repeat(mention.length - 2)} `);
	}
	return found
		.sort((a, b) => a.place - b.place)
		.flatMap(({ name, count }) => Array.from({ length: count }, () => name));
}

/** Reads what models give up, such as "Havoc autocannon or Havoc lascannon", as each thing that they can give up. */
export function getAlternatives(given: string, names: string[]): string[][] {
	return given.split(/,? or /).map((text) => findItems(text, names));
}

/** Leaves out each of some names once, such as the weapons that models give up and get back. */
export function without(list: string[], removed: string[]): string[] {
	const rest = [...removed];
	return list.filter((name) => {
		const place = rest.indexOf(name);
		if (place >= 0) rest.splice(place, 1);
		return place < 0;
	});
}

type CarriedWeapon = WeaponName & Pick<Required<Weapon>, "carried">;

/**
 * Returns how many more weapons of its type a footnote such as "Each model cannot be equipped with
 * more than 3 ranged weapons." lets each model have, given what they carry already.
 */
function getRoom(
	weapon: WeaponName,
	weapons: CarriedWeapon[],
	takers: Amount,
	footnote?: Footnote,
): number {
	const most = footnote?.most;
	if (!most || (most.type && most.type !== weapon.type))
		return Number.POSITIVE_INFINITY;

	const counted = weapons.filter(
		({ type }) => !most.type || type === most.type,
	);
	const counts = (weapons[0]?.carried ?? []).map((_, model) =>
		counted.reduce((sum, { carried }) => sum + (carried[model] ?? 0), 0),
	);
	// The models that carry the least have the most room.
	const carried =
		takers.model === undefined ? Math.min(...counts) : counts[takers.model];
	return Math.max(0, most.count - Math.floor(carried ?? 0));
}

function isItem(item: Item, weapon: WeaponName, weapons: WeaponName[]) {
	const names = weapons.map(({ name }) => name);
	return findNames(item.name, names).includes(weapon.name);
}

function countItems(items: Item[]): number {
	return items.reduce((sum, { count }) => sum + count, 0);
}

function scale(amount: Amount, factor: number): Amount {
	return { ...amount, count: amount.count * factor };
}
