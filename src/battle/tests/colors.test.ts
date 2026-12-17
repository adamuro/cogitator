import { expect, test } from "@jest/globals";
import { assignColors, getColor, listAttacking } from "../colors";
import { EMPTY_BATTLE } from "../sides";
import { createUnit } from "../unit";
import { createSquad, createWeapon, getWeapon } from "./fixtures";

test("weapons keep their colour when others come and go", () => {
	const all = assignColors([], ["rifle", "plasma", "melta"]);
	const fewer = assignColors(all, ["melta", "rifle"]);

	expect(getColor(fewer, "melta")).toBe(getColor(all, "melta"));
	expect(getColor(fewer, "rifle")).toBe(getColor(all, "rifle"));
	expect(
		getColor(assignColors(fewer, ["melta", "rifle", "grav"]), "grav"),
	).toBe(getColor(all, "plasma"));
});

test("what takes the place of something gets its colour", () => {
	const fewer = assignColors(["rifle", "plasma", "melta"], ["plasma", "melta"]);
	expect(fewer).toEqual([null, "plasma", "melta"]);

	expect(assignColors(fewer, ["grav", "melta"])).toEqual([
		null,
		"grav",
		"melta",
	]);
	expect(assignColors(fewer, ["plasma", "melta", "grav"])).toEqual([
		"grav",
		"plasma",
		"melta",
	]);
});

test("colours start from the first one if everything is new", () => {
	const fewer = assignColors(["rifle", "plasma"], ["plasma"]);

	expect(assignColors(fewer, ["grav", "melta"])).toEqual(["grav", "melta"]);
	expect(assignColors(fewer, [])).toEqual([]);
});

test("colours are never used twice", () => {
	const weapons = Array.from({ length: 10 }, (_, index) => `weapon-${index}`);
	const colors = weapons.map((id) => getColor(assignColors([], weapons), id));

	expect(new Set(colors.slice(0, 8)).size).toBe(8);
	expect(colors.slice(8)).toEqual([
		"var(--weapon-other)",
		"var(--weapon-other)",
	]);
});

test("what attacks are the weapons in use, then the rules that inflict mortal wounds", () => {
	const unit = createUnit(
		createSquad({
			weapons: [
				createWeapon(),
				createWeapon({ name: "Melta", used: [0], replaces: ["Rifle"] }),
				createWeapon({ name: "Knife", type: "melee" }),
			],
			abilities: [
				{
					name: "Bombs",
					side: "attack",
					effects: [{ type: "mortalWounds", dice: 6, value: 4 }],
				},
			],
		}),
	);
	const list = (attackType: "ranged" | "melee") =>
		listAttacking({ ...EMPTY_BATTLE, attacker: unit, attackType });
	const [rifle, knife] = ["Rifle", "Knife"].map((name) =>
		getWeapon(unit, name),
	);

	const [first, bombs, ...more] = list("ranged");
	expect(first).toBe(rifle?.id);
	expect(bombs).toBeDefined();
	expect(more).toEqual([]);
	expect(list("melee")).toEqual([knife?.id, bombs]);
	expect(listAttacking(EMPTY_BATTLE)).toEqual([]);
});
