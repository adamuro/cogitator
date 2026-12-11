import { describe, expect, test } from "@jest/globals";
import {
	type Aside,
	goBack,
	NOTHING_ASIDE,
	openLink,
	openSaved,
} from "../aside";
import { NO_DETACHMENTS } from "../detachments";
import { NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { Battle } from "../types";
import { createUnit } from "../unit";
import { createSquad } from "./fixtures";

const own = createBattle("Squad", "Enemy");
const shared = createBattle("Raiders", "Squad");

function createBattle(attacker: string, defender: string): Battle {
	return {
		attacker: createUnit(createSquad({ id: attacker, name: attacker })),
		defender: createUnit(createSquad({ id: defender, name: defender })),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
	};
}

function back(shown: Battle, from: Aside): [Battle, Aside] {
	const result = goBack(shown, from);
	if (!result) throw new Error("No fight was put aside.");
	return result;
}

describe("a link", () => {
	test("puts the player's fight aside", () => {
		expect(openLink(own, shared)).toEqual({ battle: own, isShared: false });
	});

	test("puts nothing aside when the player hasn't chosen any units", () => {
		const empty = { ...own, attacker: null, defender: null };

		expect(openLink(empty, shared)).toEqual(NOTHING_ASIDE);
	});

	test("to the fight on show puts nothing aside", () => {
		expect(openLink(own, JSON.parse(JSON.stringify(own)))).toEqual(
			NOTHING_ASIDE,
		);
	});
});

describe("going back", () => {
	const aside = openLink(own, shared);

	test("swaps the fight on show with the one put aside", () => {
		const [shown, next] = back(shared, aside);

		expect(shown).toEqual(own);
		expect(next).toEqual({ battle: shared, isShared: true });
		expect(back(own, next)).toEqual([shared, aside]);
	});

	test("needs a fight that was put aside", () => {
		expect(goBack(own, NOTHING_ASIDE)).toBeNull();
	});
});

describe("a saved fight", () => {
	test("replaces the player's fight without putting it aside", () => {
		expect(openSaved(own, NOTHING_ASIDE)).toEqual(NOTHING_ASIDE);
	});

	test("keeps the shared fight aside after the player went back to theirs", () => {
		const [shown, aside] = back(shared, openLink(own, shared));

		expect(openSaved(shown, aside)).toEqual(aside);
	});

	test("puts the shared fight on show aside in place of the player's fight", () => {
		expect(openSaved(shared, openLink(own, shared))).toEqual({
			battle: shared,
			isShared: true,
		});
	});
});
