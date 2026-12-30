import { describe, expect, it } from "@jest/globals";
import { createSquad } from "@/battle/tests/fixtures";
import { getArmyUnits, searchUnits, splitByArmy } from "../search";
import type { Unit } from "../types";

function createArmy(army: string, units: Partial<Unit>[]): Unit[] {
	return units.map((unit) =>
		createSquad({ faction: army, armies: [army], ...unit }),
	);
}

const UNITS = [
	...createArmy("Space Marines", [
		{ name: "Captain in Terminator Armour", keywords: ["CHARACTER"] },
		{ name: "Scouts", keywords: ["INFANTRY"] },
		{ name: "Land Raider", keywords: ["VEHICLE"] },
	]),
	...createArmy("Orks", [
		{ name: "Boyz", keywords: ["INFANTRY", "BATTLELINE"] },
	]),
	...createArmy("Adeptus Custodes", [{ name: "Shield-Captain" }]),
	...createArmy("T'au Empire", [
		{ name: "Fire Warriors" },
		{ name: "Kroot Scouts", allyOf: ["Space Marines"] },
	]),
];

function getNames(groups: { title: string; units: Unit[] }[]) {
	return groups.map(({ title, units }) => [
		title,
		...units.map(({ name }) => name),
	]);
}

it("lists every unit of an army", () => {
	expect(getNames(getArmyUnits(UNITS, "Space Marines"))).toEqual([
		["Characters", "Captain in Terminator Armour"],
		["Infantry", "Scouts"],
		["Vehicles", "Land Raider"],
		["Allies", "Kroot Scouts"],
	]);
});

describe("search", () => {
	/** In the order of their names, as the real catalogue has them. */
	const units = [
		...createArmy("Adepta Sororitas", [{ name: "Repentia Squad" }]),
		...createArmy("Adeptus Custodes", [
			{ name: "Caladius Grav-tank" },
			{ name: "Custodian Guard" },
			{ name: "Shield-Captain" },
		]),
		...createArmy("Adeptus Mechanicus", [{ name: "Servitor Battleclade" }]),
		...createArmy("Astra Militarum", [
			{ name: "Leman Russ Battle Tank", keywords: ["VEHICLE"] },
		]),
		...createArmy("Chaos Daemons", [
			{ name: "Daemon Prince", keywords: ["PSYKER"] },
		]),
		...createArmy("Chaos Knights", [{ name: "War Dog Brigand" }]),
		...createArmy("Chaos Space Marines", [
			{ name: "Chaos Land Raider", keywords: ["VEHICLE"] },
			{ name: "Chaos Spawn" },
		]),
		...createArmy("Imperial Agents", [
			{ name: "Primaris Psyker" },
			{ name: "Vindicare Assassin" },
		]),
		...createArmy("Imperial Knights", [{ name: "Armiger Helverin" }]),
		...createArmy("Leagues of Votann", [{ name: "Hearthkyn Warriors" }]),
		...createArmy("Necrons", [
			{ name: "C'tan Shard of the Nightbringer" },
			{ name: "Canoptek Scarab Swarms" },
		]),
		...createArmy("Orks", [
			{ name: "Beast Snagga Boyz" },
			{ name: "Boyz" },
			{ name: "Breaka Boyz" },
			{ name: "Da Red Gobbo" },
			{ name: "Deffkoptas" },
			{ name: "Kaptin Badrukk" },
			{ name: "Killa Kans" },
			{ name: "Kommandos" },
			{ name: "Meganobz" },
			{ name: "Nobz" },
			{ name: "Squighog Boyz" },
			{ name: "Stormboyz" },
			{ name: "Warboss in Mega Armour" },
		]),
		...createArmy("Space Marines", [
			{ name: "Assault Intercessor Squad" },
			{ name: "Baal Predator", keywords: ["VEHICLE"] },
			{ name: "Bladeguard Veteran Squad" },
			{ name: "Captain in Terminator Armour" },
			{ name: "Captain with Jump Pack" },
			{ name: "Hellblaster Squad" },
			{ name: "Interceptor Squad" },
			{ name: "Intercessor Squad" },
			{ name: "Land Raider", keywords: ["VEHICLE"] },
			{ name: "Ravenwing Black Knights" },
			{ name: "Roboute Guilliman" },
			{ name: "Terminator Assault Squad" },
			{ name: "Terminator Squad" },
			{ name: "Vindicator" },
			{ name: "Wardens of Ultramar" },
		]),
		...createArmy("T'au Empire", [
			{ name: "AX-1-0 Tiger Shark" },
			{ name: "Breacher Team" },
			{ name: "Strike Team" },
		]),
		...createArmy("World Eaters", [{ name: "Khorne Berzerkers" }]),
	].sort((a, b) => a.name.localeCompare(b.name));

	const search = (query: string) =>
		searchUnits(units, query).units.map(({ name }) => name);

	it("finds units by words of their name and their army, in any order", () => {
		expect(search("terminator captain")).toEqual([
			"Captain in Terminator Armour",
		]);
		expect(search("marines hellblaster")).toEqual(["Hellblaster Squad"]);
	});

	it("ignores punctuation, accents and capital letters", () => {
		expect(search("shield captain")).toEqual(["Shield-Captain"]);
		expect(search("TAU BREACHER")).toEqual(["Breacher Team"]);
		expect(search("c’tân")).toEqual(["C'tan Shard of the Nightbringer"]);
	});

	it("finds nothing for a text without letters or numbers", () => {
		expect(search("???")).toEqual([]);
	});

	describe("puts first", () => {
		it("names that start with all that's typed, even if spaces are missing", () => {
			expect(search("terminator squad")).toEqual([
				"Terminator Squad",
				"Terminator Assault Squad",
			]);
			expect(search("landraider")).toEqual([
				"Land Raider",
				"Chaos Land Raider",
			]);
			expect(search("ward")).toEqual([
				"Wardens of Ultramar",
				"War Dog Brigand",
			]);
			expect(search("c tan")).toEqual([
				"C'tan Shard of the Nightbringer",
				"Caladius Grav-tank",
			]);
		});

		it("names that start with one of the words", () => {
			expect(search("squad intercessors")).toEqual([
				"Intercessor Squad",
				"Assault Intercessor Squad",
			]);
		});

		it("squads if their name is in the plural", () => {
			expect(search("marine terminators")).toEqual([
				"Terminator Squad",
				"Terminator Assault Squad",
				"Captain in Terminator Armour",
			]);
		});

		it("names with the word before those that have it inside another one", () => {
			expect(search("guard")).toEqual([
				"Custodian Guard",
				"Bladeguard Veteran Squad",
			]);
			expect(search("red")).toEqual(["Da Red Gobbo", "Baal Predator"]);
		});

		it("names with the word before those whose army has it", () => {
			expect(search("knights")).toEqual([
				"Ravenwing Black Knights",
				"Armiger Helverin",
				"War Dog Brigand",
			]);
		});

		it("names with exactly these first letters", () => {
			expect(search("cs")).toEqual([
				"Chaos Spawn",
				"C'tan Shard of the Nightbringer",
				"Canoptek Scarab Swarms",
				"Chaos Land Raider",
			]);
		});
	});

	it.each([
		["hellblasters", "Hellblaster Squad"],
		["princes", "Daemon Prince"],
		["snagga boys", "Beast Snagga Boyz"],
	])("finds the plural %s", (query, name) => {
		expect(search(query)).toEqual([name]);
	});

	it.each([
		["commandos", "Kommandos"],
		["coptas", "Deffkoptas"],
		["berserkers", "Khorne Berzerkers"],
		["killer cans", "Killa Kans"],
		["demon prince", "Daemon Prince"],
		["hearthkin", "Hearthkyn Warriors"],
		["gilliman", "Roboute Guilliman"],
	])("finds %s, which sounds the same", (query, name) => {
		expect(search(query)).toEqual([name]);
	});

	it.each([
		["hell blasters", "Hellblaster Squad"],
		["mega nobs", "Meganobz"],
	])("finds %s, which is one word", (query, name) => {
		expect(search(query)).toEqual([name]);
	});

	it.each([
		["jumppack", "Captain with Jump Pack"],
		["terminatorarmour captain", "Captain in Terminator Armour"],
	])("finds %s, which are two words", (query, name) => {
		expect(search(query)).toEqual([name]);
	});

	it("finds the beginning of any word by its sound", () => {
		expect(search("cans")).toEqual(["Canoptek Scarab Swarms", "Killa Kans"]);
	});

	it("finds names by some of their first letters", () => {
		expect(search("lrb")).toEqual(["Leman Russ Battle Tank"]);
	});

	it("takes short words as they are", () => {
		expect(search("ca")).not.toContain("Kaptin Badrukk");
		expect(search("kns")).toEqual([]);
		// Without its last letter, it could only be the beginning of "Khorne".
		expect(search("chos")).toContain("Chaos Spawn");
	});

	it("knows what players call units and armies", () => {
		expect(search("gman")).toEqual(["Roboute Guilliman"]);
		expect(search("manz")).toEqual(["Meganobz"]);
		expect(search("ig tank")).toEqual(["Leman Russ Battle Tank"]);
		expect(search("sisters of battle")).toEqual(["Repentia Squad"]);
		expect(search("fire warriors")).toEqual(["Breacher Team", "Strike Team"]);
	});

	it("still finds names that have such a word themselves", () => {
		expect(search("primaris hellblaster")).toEqual(["Hellblaster Squad"]);
		expect(search("primaris psyker")).toEqual(["Primaris Psyker"]);
	});

	it.each([
		["a missing letter", "helblastr", "Hellblaster Squad"],
		["a missing letter in a short word", "klla kans", "Killa Kans"],
		["a letter too many", "vindiicator", "Vindicator"],
		["a wrong letter", "gukllimsn", "Roboute Guilliman"],
		["swapped letters", "hellblatser", "Hellblaster Squad"],
		["mistakes in another spelling", "commanods", "Kommandos"],
		["a wrong first letter", "jellblasters", "Hellblaster Squad"],
		["mistakes in several words", "lemon rus batle", "Leman Russ Battle Tank"],
		["mistakes in an unfinished word", "hellbal", "Hellblaster Squad"],
		["the fewest mistakes", "intercetor", "Interceptor Squad"],
	])("finds words with %s", (_, query, name) => {
		expect(search(query)).toEqual([name]);
	});

	it("puts names that start with a mistyped word first too", () => {
		expect(search("interscessor")).toEqual([
			"Intercessor Squad",
			"Assault Intercessor Squad",
		]);
	});

	it("only guesses if nothing fits as it's typed", () => {
		expect(search("vindica")).toEqual(["Vindicare Assassin", "Vindicator"]);
		expect(search("vindicat")).toEqual(["Vindicator"]);
		expect(search("vindicar")).toEqual(["Vindicare Assassin"]);
	});

	it("leaves out words that no unit has", () => {
		expect(search("10 boyz")).toEqual(search("boyz"));
		expect(search("hellblasters with plasma")).toEqual(["Hellblaster Squad"]);
	});

	it("leaves out those that tell the least if no unit has all of them", () => {
		// There are more squads than Boyz, and fewer units with "da".
		expect(search("boyz squad").slice(0, 2)).toEqual([
			"Boyz",
			"Beast Snagga Boyz",
		]);
		expect(search("da boyz").slice(0, 2)).toEqual([
			"Boyz",
			"Beast Snagga Boyz",
		]);
	});

	it("finds units by their keywords if no name fits", () => {
		expect(search("vehicle")).toEqual([
			"Baal Predator",
			"Chaos Land Raider",
			"Land Raider",
			"Leman Russ Battle Tank",
		]);
		expect(search("psyker")).toEqual(["Primaris Psyker"]);
	});

	it("only reads the first words of a long text", () => {
		expect(search(`${"qq ".repeat(5)}boyz`)).toContain("Boyz");
		expect(search(`${"qq ".repeat(1000)}boyz`)).toEqual([]);
	});

	describe("of saved units", () => {
		const isFound = (query: string, name: string) =>
			searchUnits(units, query).matches(name);

		it("finds those that fit as well as the units of the catalogue", () => {
			const name = "Intercessor Squad + Captain";
			expect(isFound("intercessors", name)).toBe(true);
			expect(isFound("captain intercessor", name)).toBe(true);
			expect(isFound("interscessors", name)).toBe(true);
			expect(isFound("intercetor", name)).toBe(false);
			expect(isFound("terminator squad", name)).toBe(false);
			expect(isFound("vindicare", "Vindicator")).toBe(false);
		});

		it("finds names that no unit of the catalogue has", () => {
			const { units: found, matches } = searchUnits(units, "smashers");
			expect(found).toEqual([]);
			expect(matches("My smashers")).toBe(true);
			expect(matches("Hellblaster Squad")).toBe(false);
		});
	});
});

describe("splitByArmy", () => {
	const { units: captains } = searchUnits(UNITS, "captain");

	it("starts with the units of the chosen army", () => {
		expect(getNames(splitByArmy(captains, "Adeptus Custodes"))).toEqual([
			["Adeptus Custodes", "Shield-Captain"],
			["Other armies", "Captain in Terminator Armour"],
		]);
	});

	it("keeps the units together if no army is chosen", () => {
		expect(getNames(splitByArmy(captains))).toEqual([
			["All armies", "Captain in Terminator Armour", "Shield-Captain"],
		]);
	});
});
