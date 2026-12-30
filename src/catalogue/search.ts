import { NICKNAMES } from "./nicknames";
import {
	countMistakes,
	getTolerance,
	simplify,
	toLetters,
	toSingular,
	toSound,
} from "./spelling";
import type { Unit } from "./types";

export interface UnitGroup {
	title: string;
	units: Unit[];
}

/** The groups of an army and the keywords of their units. The first one that fits counts. */
const ROLES: [title: string, keywords: string[]][] = [
	["Characters", ["CHARACTER"]],
	["Battleline", ["BATTLELINE"]],
	["Infantry", ["INFANTRY"]],
	["Mounted", ["MOUNTED"]],
	["Beasts", ["BEAST", "BEASTS", "SWARM"]],
	["Monsters", ["MONSTER"]],
	["Vehicles", ["VEHICLE"]],
	["Fortifications", ["FORTIFICATION"]],
];

/** Returns every army and its number of units, without allies. */
export function getArmies(units: Unit[]): Map<string, number> {
	const armies = new Map<string, number>();
	for (const name of units.flatMap((unit) => unit.armies).sort()) {
		armies.set(name, (armies.get(name) ?? 0) + 1);
	}
	return armies;
}

/** Returns every unit that an army can take, grouped by what they are. */
export function getArmyUnits(units: Unit[], army: string): UnitGroup[] {
	const own = units.filter(({ armies }) => armies.includes(army));
	const getRole = ({ keywords }: Unit) =>
		ROLES.find(([, known]) => known.some((role) => keywords.includes(role)));

	return [
		...ROLES.map((role) => ({
			title: role[0],
			units: own.filter((unit) => getRole(unit) === role),
		})),
		{ title: "Other units", units: own.filter((unit) => !getRole(unit)) },
		{ title: "Allies", units: units.filter((unit) => isAlly(unit, army)) },
	].filter((group) => group.units.length > 0);
}

/** Groups what a search found. The units of the chosen army come first. */
export function splitByArmy(units: Unit[], army?: string): UnitGroup[] {
	const isOwn = (unit: Unit) => army !== undefined && canTake(army, unit);

	return [
		{ title: army ?? "", units: units.filter(isOwn) },
		{
			title: army ? "Other armies" : "All armies",
			units: units.filter((unit) => !isOwn(unit)),
		},
	].filter((group) => group.units.length > 0);
}

/** Whether a unit can be part of an army, also as an ally. */
export function canTake(army: string, unit: Unit): boolean {
	return unit.armies.includes(army) || isAlly(unit, army);
}

function isAlly({ allyOf = [] }: Unit, army: string): boolean {
	return allyOf.includes(army);
}

/** What a player is looking for. */
export interface Search {
	/** The units that fit, best ones first. */
	units: Unit[];
	/** Whether something else fits as well as they do by its name, such as a saved unit. */
	matches: (name: string) => boolean;
}

/**
 * What it costs something if its name doesn't start with what the player typed. The best match costs the least, and
 * whatever costs a lot more isn't shown, so a guess never gets in the way of what fits as it's typed.
 */
const COSTS = {
	/**
	 * It's in one piece instead of several, such as "landraider", or the other way round. The plural of a squad is one
	 * as well: "intercessors" are the first letters of "intercessorsquad".
	 */
	pieces: 1,
	/** The name starts with one of the words. */
	firstWord: 2,
	/** The words are further back in the name. */
	otherWord: 4,
	/** A word is the first letters of a name, such as "lrbt". */
	initials: 1,
	/** The army has it instead of the name. */
	army: 2,
	/** It's inside another word. */
	part: 5,
	/** It only sounds the same, or it's in the plural, or it's some of the first letters. */
	sound: 10,
	/** A keyword has it instead of the name. */
	keyword: 200,
	/** It has mistakes. This is for each of them. */
	mistake: 400,
	/** It's missing. Words that tell more cost more. */
	missing: 2000,
};
const MAX_DIFFERENCE = 100;

/** More than names have, so that the page isn't busy for long if somebody pastes a whole army list. */
const MAX_WORDS = 12;

/** What the player typed, or the same with the name that a nickname stands for. */
interface Reading {
	text: string;
	words: Word[];
	/** All of it in one piece. */
	joined: string;
	joinedSound: string;
}

interface Word {
	text: string;
	sound: string;
	/** What it costs a name by how it has the word, for those that have been compared already. */
	costs: Map<Name, number>;
	/** The words that it can stand for if it's mistyped, once nothing is found without mistakes. */
	meant?: ReadonlyMap<string, number>;
	/** What it costs something not to have it, once nothing has all of the words. */
	missing?: number;
}

/**
 * Finds units by the words of their name and army in any order, also by their beginnings, plurals, first letters
 * ("lrbt"), nicknames and other spellings that sound the same. If no unit has all of the words that way, they can have
 * mistakes, and if that's not enough, some of them can be missing.
 */
export function searchUnits(units: Unit[], query: string): Search {
	const { entries, words: known } = getIndex(units);
	const find = (readings: Reading[]) =>
		entries
			.map((entry) => ({ unit: entry.unit, cost: getCost(entry, readings) }))
			.filter(({ cost }) => cost < Infinity)
			.sort((a, b) => a.cost - b.cost);

	const text = simplify(query).split(" ").slice(0, MAX_WORDS).join(" ");
	const words = new Map<string, Word>();
	const readings = replaceNicknames(text).map((text) => readText(text, words));
	let found = find(readings);
	if (found.length === 0) {
		for (const word of words.values()) {
			word.meant = findMeant(word.text, known);
			word.costs.clear();
		}
		found = find(readings);
	}
	if (found.length === 0) {
		for (const word of words.values()) {
			word.missing = getMissingCost(word, entries);
		}
		found = find(readings);
	}

	const limit = (found[0]?.cost ?? Infinity) + MAX_DIFFERENCE;
	return {
		units: found.filter(({ cost }) => cost < limit).map(({ unit }) => unit),
		matches: (name) => getCost(createEntry(name), readings) < limit,
	};
}

const PATTERNS = Object.entries(NICKNAMES).map(([nickname, names]) => ({
	pattern: new RegExp(`\\b${nickname.replaceAll(" ", "s? ")}(e?s)?\\b`),
	names: names.map(simplify),
}));

/** The text as it's typed, and with the names that the nicknames in it stand for. */
function replaceNicknames(text: string): string[] {
	const replaced = PATTERNS.filter(({ pattern }) => pattern.test(text)).reduce(
		(texts, { pattern, names }) =>
			texts.flatMap((text) => names.map((name) => text.replace(pattern, name))),
		[text],
	);
	return [...new Set([text, ...replaced])];
}

/** @param known Words that have been read already, which readings share. */
function readText(text: string, known: Map<string, Word>): Reading {
	const words = text
		.split(" ")
		.filter(Boolean)
		.map((text) => {
			const word: Word = known.get(text) ?? {
				text,
				sound: toSound(text),
				costs: new Map(),
			};
			known.set(text, word);
			return word;
		});
	return {
		text,
		words,
		joined: words.map(({ text }) => text).join(""),
		joinedSound: words.map(({ sound }) => sound).join(""),
	};
}

/** Returns the words that a mistyped one can stand for, with the number of mistakes. */
function findMeant(typed: string, known: Iterable<string>) {
	const tolerance = getTolerance(typed);
	// Too little is left of a short word without its last letter.
	const letters = toLetters(typed.length > 4 ? toSingular(typed) : typed);
	const meant = new Map<string, number>();
	for (const word of tolerance > 0 ? known : []) {
		const mistakes = countMistakes(letters, word, tolerance);
		if (mistakes <= tolerance) meant.set(word, mistakes);
	}
	return meant;
}

/** Short words and those that many units have tell less, so "da boyz" and "boyz squad" are still about the Boyz. */
function getMissingCost(word: Word, entries: Entry[]): number {
	const having = entries.filter(
		(entry) => getWordCost(entry, word) < Infinity,
	).length;
	const rarity = Math.log2(entries.length / Math.max(having, 1));
	return COSTS.missing + Math.round(10 * word.text.length * rarity);
}

/** The least that any of the readings costs something. It's Infinity if it isn't found. */
function getCost(entry: Entry, readings: Reading[]): number {
	return Math.min(
		...readings.map((reading) =>
			Math.min(
				getStartCost(entry.name, reading),
				getWordsCost(entry, reading.words),
			),
		),
	);
}

/** What it costs a name to start with all that's typed. */
function getStartCost(name: Name, { text, joined, joinedSound }: Reading) {
	if (text === "") return Infinity;
	if (name.text.startsWith(text)) return 0;
	if (isInOnePiece(name.texts[0], joined)) return COSTS.pieces;
	return soundsLikeStart(name.sounds[0], joinedSound) ? COSTS.sound : Infinity;
}

/** Whether a name starts with a text if its spaces don't count. Short texts would soon be parts of two words. */
function isInOnePiece(own = "", typed: string): boolean {
	return typed.length > 3 && own.startsWith(typed);
}

/** Whether something starts with a text by its sound. Short ones soon sound like others. */
function soundsLikeStart(own = "", typed: string): boolean {
	return typed.length > 2 && own.startsWith(typed);
}

/** What it costs something to have the words in any order, but not all of them can be missing. */
function getWordsCost(entry: Entry, words: Word[]): number {
	const costs = words.map((word) => getWordCost(entry, word));
	if (costs.every((cost) => cost >= COSTS.missing)) return Infinity;

	const { sounds, words: ownWords } = entry.name;
	const isStart = words.some(
		({ sound, meant }) =>
			soundsLikeStart(sounds[0], sound) || meant?.has(ownWords[0] ?? ""),
	);
	return costs.reduce(
		(sum, cost) => sum + cost,
		isStart ? COSTS.firstWord : COSTS.otherWord,
	);
}

function getWordCost({ name, armies, keywords }: Entry, word: Word): number {
	let cost = Math.min(getNameCost(name, word), word.missing ?? Infinity);
	for (const army of armies) {
		cost = Math.min(cost, getNameCost(army, word) + COSTS.army);
	}
	for (const keyword of keywords) {
		cost = Math.min(cost, getNameCost(keyword, word) + COSTS.keyword);
	}
	return cost;
}

function getNameCost(name: Name, word: Word): number {
	const cost = word.costs.get(name) ?? compare(name, word);
	word.costs.set(name, cost);
	return cost;
}

function compare(name: Name, { text, sound, meant }: Word): number {
	if (` ${name.text}`.includes(` ${text}`)) return 0;
	if (name.initials === text) return COSTS.initials;
	if (name.texts.some((own) => isInOnePiece(own, text))) return COSTS.pieces;
	if (name.text.includes(text)) return COSTS.part;
	if (
		name.sounds.some((own) => soundsLikeStart(own, sound)) ||
		(sound.length > 3 && name.sound.includes(sound)) ||
		name.initials.startsWith(text)
	) {
		return COSTS.sound;
	}
	const mistakes = name.words.map((own) => meant?.get(own) ?? Infinity);
	return COSTS.mistake * Math.min(...mistakes);
}

/** A name in the spellings that a search compares. */
interface Name {
	/** Without punctuation. */
	text: string;
	sound: string;
	/** The same from each word on, in one piece. */
	texts: string[];
	sounds: string[];
	/** The letters of its words, for mistakes in them. */
	words: string[];
	/** The first letters of its words. */
	initials: string;
}

function createName(name: string): Name {
	const text = simplify(name);
	const texts = text.split(" ");
	const sounds = texts.map(toSound);
	const join = (parts: string[]) =>
		parts.map((_, index) => parts.slice(index).join(""));
	return {
		text,
		sound: sounds.join(" "),
		texts: join(texts),
		sounds: join(sounds),
		words: texts.map(toLetters),
		initials: texts.map((word) => word.charAt(0)).join(""),
	};
}

/** Something that can be found. */
interface Entry {
	name: Name;
	/** The armies that can have it. */
	armies: Name[];
	keywords: Name[];
}

function createEntry(name: string): Entry {
	return { name: createName(name), armies: [], keywords: [] };
}

interface Index {
	entries: (Entry & { unit: Unit })[];
	/** The letters of every word that a player can mean. */
	words: ReadonlySet<string>;
}

/** What searches need of the units, which is only made once, since they have to keep up with typing. */
const INDEXES = new WeakMap<Unit[], Index>();

/** Makes what searches need of the units, which the first one would have to wait for otherwise. */
export function prepareSearch(units: Unit[]) {
	getIndex(units);
}

function getIndex(units: Unit[]): Index {
	const index = INDEXES.get(units) ?? createIndex(units);
	INDEXES.set(units, index);
	return index;
}

function createIndex(units: Unit[]): Index {
	// Many units share their armies and keywords.
	const names = new Map<string, Name>();
	const getName = (text: string) => {
		const name = names.get(text) ?? createName(text);
		names.set(text, name);
		return name;
	};
	const entries = units.map((unit) => ({
		unit,
		name: getName(unit.name),
		armies: unit.armies.map(getName),
		keywords: unit.keywords.map(getName),
	}));
	return {
		entries,
		words: new Set([...names.values()].flatMap(({ words }) => words)),
	};
}
