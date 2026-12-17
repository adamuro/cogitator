import { describe, expect, test } from "@jest/globals";
import type { SharedFight } from "@/battle/share";
import { sharedFight } from "../shared-fight";

const attack: Required<Omit<SharedFight, "a">> = {
	v: 1,
	u: [["squad", "leader"], null],
	g: ["fire", null],
	d: [["gladius", "anvil"], []],
	e: ["artificer-armour", null],
	x: { attacker: { weapons: { "squad-weapon-0|Rifle": { extra: 2 } } } },
};
const fight: Required<SharedFight> = {
	...attack,
	a: [attack, { v: 1, u: [["raiders"], null], g: [null, null] }],
};

describe("A fight that a player saves in their account", () => {
	test("is kept as it is, with everything that it uses", () => {
		expect(sharedFight.parse(fight)).toEqual(fight);
	});

	test("can do without detachments, enhancements, changes and other attackers", () => {
		const { v, u, g } = fight;
		expect(sharedFight.parse({ v, u, g })).toEqual({ v, u, g });
	});

	test("is refused if it has something else, or too much", () => {
		expect(sharedFight.safeParse({ ...fight, y: 1 }).success).toBe(false);
		expect(
			sharedFight.safeParse({ ...fight, x: "a".repeat(60_000) }).success,
		).toBe(false);
	});

	test("is refused with more attackers than it can have, or with ones that don't attack", () => {
		const isAccepted = (a: unknown[]) =>
			sharedFight.safeParse({ ...fight, a }).success;

		expect(isAccepted(Array.from({ length: 7 }, () => attack))).toBe(true);
		expect(isAccepted(Array.from({ length: 8 }, () => attack))).toBe(false);
		expect(isAccepted([{ ...attack, u: [null, ["squad"]] }])).toBe(false);
		expect(isAccepted([{ ...attack, a: [attack] }])).toBe(false);
	});
});
