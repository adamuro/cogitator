import { describe, expect, test } from "@jest/globals";
import { MAX_NAME_LENGTH } from "@/lib/saved-fights";
import {
	addSavedFight,
	canRebuild,
	findChangedFight,
	findSavedFight,
	getFightName,
	getKind,
	getNameAfter,
	getOfKind,
	planMove,
	readSavedFights,
	renameSavedFight,
	replaceSavedFight,
	restoreSavedFight,
	type SavedFight,
} from "../saved";
import type { SharedFight } from "../share";
import { NO_SITUATION } from "../simulation";
import type { Battle } from "../types";
import { createUnit } from "../unit";
import { createSquad } from "./fixtures";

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

function createBattle(attacker: string, defender: string): Battle {
	return {
		attacker: createUnit(createSquad({ name: attacker })),
		defender: createUnit(createSquad({ name: defender })),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: { attacker: null, defender: null },
		detachments: { attacker: [], defender: [] },
	};
}

const squad = describeFight("squad", "enemy");
const raiders = describeFight("raiders", "squad");
const attacker: SharedFight = { ...squad, u: [["squad"], null] };
const defender: SharedFight = { ...squad, u: [null, ["enemy"]] };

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

describe("a saved fight with one side", () => {
	const fights = [
		save("Squad vs Enemy", squad),
		save("Squad", attacker),
		save("Enemy", defender),
	];

	test("is an attacker or a defender", () => {
		expect(fights.map(({ fight }) => getKind(fight))).toEqual([
			"fight",
			"attacker",
			"defender",
		]);
		// Custom units have no datasheets.
		expect(getKind({ ...squad, u: [[], null] })).toBe("attacker");
		expect(getKind({ ...squad, u: [[], []] })).toBe("fight");
		// The app doesn't save fights without units, but the server has to count them as what they're saved as.
		expect(getKind({ ...squad, u: [null, null] })).toBe("attacker");
		expect(getOfKind(fights, "defender")).toEqual([fights[2]]);
	});

	test("is read back, and has the name of its unit", () => {
		expect(readSavedFights(JSON.stringify(fights))).toEqual(fights);
		expect(
			getFightName({ ...createBattle("Squad", "Enemy"), attacker: null }),
		).toBe("Enemy");
	});

	test("can have been changed, unless it has another unit now", () => {
		const [, saved] = fights;
		const changed = { ...attacker, g: ["fire", null] } as SharedFight;

		expect(findChangedFight(fights, saved?.id ?? null, changed)).toBe(saved);
		expect(
			findChangedFight(fights, saved?.id ?? null, {
				...attacker,
				u: [["raiders"], null],
			}),
		).toBe(undefined);
	});
});

test("a saved fight can be opened while its datasheets are there", () => {
	const datasheets = new Map([["squad", {}]]);

	expect(canRebuild(save("Squad", attacker), datasheets)).toBe(true);
	expect(canRebuild(save("Enemy", defender), datasheets)).toBe(false);
	expect(canRebuild(save("Squad vs Enemy", squad), datasheets)).toBe(false);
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

describe("undoing a change to the saved fights", () => {
	const oldest = save("Oldest", squad, new Date(2026, 0, 1));
	const middle = save("Middle", raiders, new Date(2026, 0, 2));
	const newest = save("Newest", attacker, new Date(2026, 0, 3));

	test("puts a deleted fight back in its place", () => {
		expect(restoreSavedFight([newest, oldest], middle)).toEqual([
			newest,
			middle,
			oldest,
		]);
		expect(restoreSavedFight([middle, oldest], newest)).toEqual([
			newest,
			middle,
			oldest,
		]);
		expect(restoreSavedFight([newest, middle], oldest)).toEqual([
			newest,
			middle,
			oldest,
		]);
	});

	test("puts an overwritten fight back the way that it was", () => {
		const overwritten = replaceSavedFight(
			[newest, middle, oldest],
			oldest.id,
			"Changed",
			raiders,
		);

		expect(restoreSavedFight(overwritten, oldest)).toEqual([
			newest,
			middle,
			oldest,
		]);
	});
});

describe("overwriting a saved fight", () => {
	const old = save("Squad vs Enemy", squad, new Date(2026, 0, 1));
	const other = save("Squad again", squad, new Date(2026, 0, 2));

	test("puts the new fight in its place, as the newest one", () => {
		const fights = replaceSavedFight([other, old], old.id, " New ", raiders);

		expect(fights).toEqual([
			{ id: old.id, name: "New", fight: raiders, createdAt: expect.any(Date) },
			other,
		]);
		expect(fights[0]?.createdAt.getTime()).toBeGreaterThan(
			other.createdAt.getTime(),
		);
	});

	test("changes a name that says who fights whom", () => {
		const before = createBattle("Squad", "Enemy");
		const after = createBattle("Raiders", "Squad");

		expect(getFightName(before)).toBe("Squad vs Enemy");
		expect(getNameAfter(old, before, after)).toBe("Raiders vs Squad");
	});

	test("keeps a name that the player chose", () => {
		const battle = createBattle("Squad", "Enemy");

		expect(getNameAfter({ ...old, name: "Alpha strike" }, battle, battle)).toBe(
			"Alpha strike",
		);
		expect(getNameAfter(old, null, battle)).toBe(old.name);
	});

	test("recognises a name that was cut down when it was saved", () => {
		const long = createBattle("x".repeat(300), "Enemy");
		const saved = save(getFightName(long), squad);

		expect(getNameAfter(saved, long, createBattle("Squad", "Enemy"))).toBe(
			"Squad vs Enemy",
		);
	});
});

test("a changed fight is the saved one until it has other units", () => {
	const saved = save("Squad vs Enemy", squad);
	const fights = [save("Raiders vs Squad", raiders), saved];
	const joined: SharedFight = { ...squad, u: [["squad", "lord"], ["enemy"]] };

	expect(findChangedFight(fights, saved.id, joined)).toBe(saved);
	expect(findChangedFight(fights, saved.id, raiders)).toBe(undefined);
	expect(findChangedFight(fights, null, joined)).toBe(undefined);
	expect(findChangedFight(fights, "deleted", joined)).toBe(undefined);
	expect(findChangedFight(undefined, saved.id, joined)).toBe(undefined);
	expect(findChangedFight(fights, saved.id, null)).toBe(undefined);
});

describe("a saved fight with several attackers", () => {
	const both: SharedFight = {
		...squad,
		a: [{ ...raiders, u: [["raiders"], null] }],
	};

	test("has all of their names", () => {
		const battle = createBattle("Squad", "Enemy");
		const other = {
			...createBattle("Raiders", "Enemy"),
			defender: null,
		};

		expect(getFightName({ ...battle, others: [other] })).toBe(
			"Squad, Raiders vs Enemy",
		);
	});

	test("is still a fight, not an attacker", () => {
		expect(getKind(both)).toBe("fight");
	});

	test("can be opened while the datasheets of all of them are there", () => {
		const saved = save("Squad, Raiders vs Enemy", both);
		const ids = ["squad", "enemy", "raiders"];
		const getDatasheets = (known: string[]) =>
			new Map(known.map((id) => [id, {}]));

		expect(canRebuild(saved, getDatasheets(ids))).toBe(true);
		expect(canRebuild(saved, getDatasheets(ids.slice(0, 2)))).toBe(false);
	});

	test("stays the same one when attackers join it or leave it", () => {
		const alone = save("Squad vs Enemy", squad);
		const several = save("Squad, Raiders vs Enemy", both);
		const left: SharedFight = { ...squad, u: [["raiders"], ["enemy"]] };
		const others: SharedFight = { ...squad, u: [["lord"], ["enemy"]] };

		expect(findChangedFight([alone], alone.id, both)).toBe(alone);
		expect(findChangedFight([several], several.id, left)).toBe(several);
		expect(findChangedFight([several], several.id, others)).toBe(undefined);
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

	test("has room for as many fights as for attackers and for defenders", () => {
		const waiting = [
			older,
			newer,
			save("Squad", attacker, new Date(2026, 0, 3)),
			save("Enemy", defender, new Date(2026, 0, 4)),
		];
		const other = { ...defender, u: [null, ["raiders"]] } as SharedFight;

		expect(planMove(waiting, [save("Raiders", other)], 1)).toEqual({
			send: [newer, waiting[2]],
			forget: [],
		});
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
