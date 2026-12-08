import { MAX_NAME_LENGTH } from "@/lib/saved-fights";
import { describe, expect, test } from "@jest/globals";
import {
	type SavedFight,
	addSavedFight,
	findSavedFight,
	planMove,
	readSavedFights,
	renameSavedFight,
} from "../saved";
import type { SharedFight } from "../share";

function describeFight(attacker: string, defender: string): SharedFight {
	return { v: 1, u: [[attacker], [defender]], g: [null, null] };
}

function save(
	name: string,
	fight: SharedFight,
	createdAt = new Date(),
): SavedFight {
	const [saved] = addSavedFight([], name, fight);
	if (!saved) throw new Error("Nothing was saved.");
	return { ...saved, createdAt };
}

const squad = describeFight("squad", "enemy");
const raiders = describeFight("raiders", "squad");

describe("fights saved in the browser", () => {
	test("are read back the way they were saved, newest first", () => {
		const fights = addSavedFight(
			addSavedFight([], "Squad vs Enemy", squad),
			"Raiders vs Squad",
			raiders,
		);

		expect(readSavedFights(JSON.stringify(fights))).toEqual(fights);
		expect(fights.map(({ name }) => name)).toEqual([
			"Raiders vs Squad",
			"Squad vs Enemy",
		]);
	});

	test("get ids that the account can take over", () => {
		expect(save("Squad vs Enemy", squad).id).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
	});

	test("leave out what isn't a fight", () => {
		const fight = save("Squad vs Enemy", squad);
		const stored = JSON.stringify([
			fight,
			{ ...fight, id: "1" },
			{ ...fight, name: " " },
			{ ...fight, fight: { v: 2 } },
			{ ...fight, createdAt: "yesterday" },
			null,
		]);

		expect(readSavedFights(stored)).toEqual([fight]);
	});

	test("are none when nothing or something else is stored", () => {
		expect(readSavedFights(null)).toEqual([]);
		expect(readSavedFights("{")).toEqual([]);
		expect(readSavedFights('{"fights":[]}')).toEqual([]);
	});
});

describe("renaming a saved fight", () => {
	const fights = [save("Squad vs Enemy", squad), save("Raiders", raiders)];
	const [first, second] = fights;
	if (!first || !second) throw new Error("Nothing was saved.");

	test("changes only its name", () => {
		expect(renameSavedFight(fights, first.id, "  Alpha strike ")).toEqual([
			{ ...first, name: "Alpha strike" },
			second,
		]);
	});

	test("keeps the old name instead of an empty one", () => {
		expect(renameSavedFight(fights, first.id, "   ")).toBe(fights);
	});

	test("cuts a name down to what the account takes", () => {
		const [renamed] = renameSavedFight(fights, first.id, "x".repeat(300));

		expect(renamed?.name).toHaveLength(MAX_NAME_LENGTH);
	});
});

test("a saved fight is found whatever the order of its keys", () => {
	const reordered = JSON.parse(
		'{"g":[null,null],"u":[["squad"],["enemy"]],"v":1}',
	);
	const fights = [save("Raiders vs Squad", raiders), save("Squad", squad)];

	expect(findSavedFight(fights, reordered)).toBe(fights[1]);
	expect(findSavedFight(fights, describeFight("squad", "raiders"))).toBe(
		undefined,
	);
	expect(findSavedFight(fights, null)).toBe(undefined);
});

describe("moving fights from the browser to the account", () => {
	const older = save("Squad vs Enemy", squad, new Date(2026, 0, 1));
	const newer = save("Raiders vs Squad", raiders, new Date(2026, 0, 2));

	test("sends the newest ones that there's room for", () => {
		expect(planMove([older, newer], [], 1)).toEqual({
			send: [newer],
			forget: [],
		});
		expect(planMove([older, newer], [], 0).send).toEqual([]);
	});

	test("forgets fights that the account has already, or that are there twice", () => {
		const again = save("Squad vs Enemy", squad, new Date(2026, 0, 3));
		const account = [save("Raiders vs Squad", raiders)];

		expect(planMove([older, newer, again], account, 10)).toEqual({
			send: [again],
			forget: [newer, older],
		});
	});
});
