import { createSquad } from "@/battle/tests/fixtures";
import { expect, test } from "@jest/globals";
import { getArmies, shareWithChapters } from "../armies";

const FACTIONS = ["Space Marines", "Astra Militarum", "Genestealer Cults"];

function createUnit(name: string, faction: string, list = faction) {
	return createSquad({
		name,
		faction,
		...getArmies(faction, list, FACTIONS),
	});
}

test("allies belong to their own army", () => {
	const ally = createUnit("Valkyrie", "Astra Militarum", "Genestealer Cults");

	expect(ally.armies).toEqual(["Astra Militarum"]);
	expect(ally.allyOf).toEqual(["Genestealer Cults"]);
});

test("chapters share the units that don't belong to another chapter", () => {
	const keywords: Record<string, string[]> = {
		Dante: ["Adeptus Astartes", "Blood Angels"],
		Calgar: ["Adeptus Astartes", "Ultramarines"],
		Boyz: ["Orks"],
	};
	const units = shareWithChapters(
		[
			createUnit("Dante", "Blood Angels", "Space Marines"),
			createUnit("Impulsor", "Blood Angels", "Space Marines"),
			createUnit("Impulsor", "Space Marines"),
			createUnit("Intercessors", "Space Marines"),
			createUnit("Calgar", "Space Marines"),
			createUnit("Boyz", "Orks"),
		],
		({ name }) => keywords[name] ?? ["Adeptus Astartes"],
	);

	expect(units.map(({ name, armies }) => [name, armies])).toEqual([
		["Dante", ["Space Marines", "Blood Angels"]],
		["Impulsor", ["Space Marines", "Blood Angels"]],
		["Impulsor", ["Space Marines"]],
		["Intercessors", ["Space Marines", "Blood Angels"]],
		["Calgar", ["Space Marines"]],
		["Boyz", ["Orks"]],
	]);
});
