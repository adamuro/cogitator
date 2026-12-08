import { describe, expect, test } from "@jest/globals";
import { type Aside, NOTHING_ASIDE, goBack, openLink } from "../aside";
import { NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { Battle } from "../types";
import { createUnit } from "../unit";
import { createSquad } from "./fixtures";

const own = createBattle("Squad", "Enemy");
const first = createBattle("Raiders", "Squad");
const second = createBattle("Hunters", "Raiders");

function createBattle(attacker: string, defender: string): Battle {
	return {
		attacker: createUnit(createSquad({ id: attacker, name: attacker })),
		defender: createUnit(createSquad({ id: defender, name: defender })),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
	};
}

/** The fight as the app reads it again from the browser's storage. */
function reload<T>(value: T): T {
	return JSON.parse(JSON.stringify(value));
}

describe("a link", () => {
	test("puts the player's fight aside", () => {
		expect(openLink(own, NOTHING_ASIDE, first)).toEqual({
			battle: own,
			isShared: false,
			opened: JSON.stringify(first),
		});
	});

	test("puts nothing aside when the player hasn't chosen any units", () => {
		const empty = { ...own, attacker: null, defender: null };

		expect(openLink(empty, NOTHING_ASIDE, first).battle).toBeNull();
	});

	test("keeps the player's fight while they open links one after another", () => {
		const aside = reload(openLink(own, NOTHING_ASIDE, first));

		expect(openLink(reload(first), aside, second).battle).toEqual(own);
	});

	test("puts the shared fight aside instead once the player changed it", () => {
		const aside = openLink(own, NOTHING_ASIDE, first);
		const changed: Battle = { ...first, attackType: "melee" };

		expect(openLink(changed, aside, second)).toEqual({
			battle: changed,
			isShared: false,
			opened: JSON.stringify(second),
		});
	});

	test("to the fight on show keeps what was put aside", () => {
		const aside = openLink(own, NOTHING_ASIDE, first);

		expect(openLink(first, aside, first).battle).toEqual(own);
	});
});

describe("going back", () => {
	const aside = openLink(own, NOTHING_ASIDE, first);

	function back(shown: Battle, from: Aside): [Battle, Aside] {
		const result = goBack(shown, from);
		if (!result) throw new Error("No fight was put aside.");
		return result;
	}

	test("swaps the fight on show with the one put aside", () => {
		const [shown, next] = back(first, aside);

		expect(shown).toEqual(own);
		expect(next).toEqual({ ...aside, battle: first, isShared: true });
		expect(back(own, next)).toEqual([first, aside]);
	});

	test("leaves the shared fight unchanged, so another link keeps the player's own", () => {
		const [mine, next] = back(first, aside);
		const [shown, again] = back(mine, next);

		expect(openLink(shown, again, second).battle).toEqual(own);
	});

	test("needs a fight that was put aside", () => {
		expect(goBack(own, NOTHING_ASIDE)).toBeNull();
	});
});
