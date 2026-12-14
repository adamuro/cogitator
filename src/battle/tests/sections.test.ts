import { describe, expect, test } from "@jest/globals";
import { isSectionOpen, type SectionId } from "../sections";
import { createCustomUnit, createUnit } from "../unit";
import { createSquad } from "./fixtures";

const ALL: SectionId[] = [
	"detachment",
	"models",
	"weapons",
	"wargear",
	"abilities",
	"rules",
	"modifiers",
	"situation",
];

describe("isSectionOpen", () => {
	const squad = createUnit(createSquad());

	test("starts with only the detachment and the models open", () => {
		expect(ALL.filter((id) => isSectionOpen({}, id, squad))).toEqual([
			"detachment",
			"models",
		]);
	});

	test("starts with the weapons of a custom unit open too", () => {
		const custom = createCustomUnit("Mine");
		expect(ALL.filter((id) => isSectionOpen({}, id, custom))).toEqual([
			"detachment",
			"models",
			"weapons",
		]);
	});

	test("keeps what the player opened and closed", () => {
		const sections = { models: false, rules: true };
		expect(ALL.filter((id) => isSectionOpen(sections, id, squad))).toEqual([
			"detachment",
			"rules",
		]);
	});
});
