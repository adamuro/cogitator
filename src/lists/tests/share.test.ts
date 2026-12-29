import { describe, expect, it } from "@jest/globals";
import { createSquad, createWeapon } from "@/battle/tests/fixtures";
import { getUnitName, getWeaponCount } from "@/battle/unit";
import type { Catalogue } from "@/catalogue/types";
import { type ImportedList, matchList } from "../match";
import { getListPath, openList, readListPath, shareList } from "../share";
import type { ReadList } from "../types";
import { catalogue, createList, models, SQUAD } from "./fixtures";

type Names = Pick<Catalogue, "units" | "detachments">;

/** A list with everything that a link carries. */
const LIST = createList([
	SQUAD,
	{ name: "Captain", group: 1, items: [{ name: "Bolt Pistol", count: 1 }] },
	{
		name: "Intercessors",
		points: 160,
		size: 10,
		group: 1,
		items: [{ name: "Bolt Rifle", count: 10 }],
	},
	{
		name: "Captain",
		points: 90,
		items: [{ name: "Master-crafted Bolter", count: 1 }],
		enhancement: "Artificer Armour",
	},
]);

/** What the player who shares a list calls it. */
const OWN = { id: "k3x9a0bz", name: "Night Watch" };

/** What a link to a list opens as, once its names have been looked up again. */
function share(list: ReadList, names: Names = catalogue, later = names) {
	const code = shareList(OWN, matchList(list, names), names);
	return matchList(openList(code, later).list, later);
}

/** Everything about a list that players see, without the ids that each unit gets. */
function describeList({ army, detachments, units, missing }: ImportedList) {
	return {
		army,
		detachments,
		missing,
		units: units.map(({ unit, problems }) => ({
			name: getUnitName(unit),
			models: unit.models.map(({ name, count }) => [name, count]),
			weapons: unit.weapons.map((weapon) => [
				weapon.name,
				getWeaponCount(unit, weapon),
			]),
			enhancement: unit.enhancement?.name,
			problems,
		})),
	};
}

function expectSame(list: ReadList, names?: Names) {
	expect(describeList(share(list, names))).toEqual(
		describeList(matchList(list, names ?? catalogue)),
	);
}

describe("a link to a list", () => {
	it("has the same units, set up the same way", () => {
		expectSame(LIST);
		expect(describeList(share(LIST))).toMatchObject({
			army: "Space Marines",
			detachments: ["gladius"],
			units: [
				{
					name: "Intercessor Squad",
					weapons: [
						["Bolt Rifle", 4],
						["Bolt Pistol", 0],
						["Plasma Pistol", 1],
						["Knives and Fists", 5],
					],
				},
				{ name: "Intercessor Squad + Captain" },
				{ name: "Captain", enhancement: "Artificer Armour" },
			],
		});
	});

	it("names the models if their number alone doesn't say which ones they are", () => {
		const mixed = createSquad({
			id: "mixed",
			name: "Mixed Squad",
			armies: ["Space Marines"],
			models: ["Gunner", "Loader"].map((name) => ({
				name,
				count: 2,
				maxCount: 6,
				toughness: 4,
				wounds: 2,
				save: 3,
			})),
		});
		const names = { ...catalogue, units: [...catalogue.units, mixed] };
		const list = createList([
			{
				name: "Mixed Squad",
				items: [models("Gunner", 1, "Rifle"), models("Loader", 5, "Rifle")],
			},
		]);

		expectSame(list, names);
		expect(describeList(share(list, names)).units[0]?.models).toEqual([
			["Gunner", 1],
			["Loader", 5],
		]);
	});

	it("has what couldn't be found or set up, in its own words", () => {
		const list = createList([
			{
				...SQUAD,
				size: 12,
				items: [
					{ name: "Plasma Pistol", count: 70 },
					{ name: "Shas’ui’s  Bolt of Dawn", count: 3 },
					{ name: "Болтер", count: 1 },
				],
			},
			{ name: "Primaris Ancient", points: 50, items: [] },
		]);

		const shared = describeList(share(list));
		expect(shared.missing).toEqual(["Primaris Ancient"]);
		expect(shared.units[0]?.problems).toEqual([
			{ type: "unknown", name: "Shas’ui’s Bolt of Dawn" },
			{ type: "unknown", name: "Болтер" },
			{ type: "models", name: "Intercessor Squad", wanted: 12, count: 10 },
			{ type: "count", name: "Plasma Pistol", wanted: 70, count: 10 },
		]);
	});

	it("has the list's id and the name that the player gave it, which says nothing about its army", () => {
		const list = matchList(LIST, catalogue);
		for (const name of ["World Eaters", "Żółta armia 🐸", "Orks - and more"]) {
			const code = shareList({ ...OWN, name }, list, catalogue);
			const opened = openList(code, catalogue);
			expect(opened).toMatchObject({ ...OWN, name });
			expect(matchList(opened.list, catalogue).army).toBe("Space Marines");
		}
	});

	it("spells out a name whose characters stand for another one", () => {
		// The same three characters are left of both.
		const [first, second] = ["Artificer Scythe", "Assault Sword of Ash"];
		const armed = createSquad({
			id: "armed",
			name: "Armed Squad",
			armies: ["Space Marines"],
			weapons: [first, second].map((name) => createWeapon({ name })),
		});
		const names = { ...catalogue, units: [armed] };
		const list = createList([
			{
				name: "Armed Squad",
				items: [
					{ name: first, count: 4 },
					{ name: second, count: 1 },
				],
			},
		]);

		expectSame(list, names);
	});

	it("still has the same units once an update has moved everything around", () => {
		const moved = {
			units: [...catalogue.units].reverse().map((unit) => ({
				...unit,
				id: `new-${unit.id}`,
				leads: unit.leads.map((id) => `new-${id}`),
				weapons: [...unit.weapons].reverse(),
			})),
			detachments: [...catalogue.detachments].reverse(),
		};
		const sort = (list: ImportedList) =>
			describeList(list).units.map((unit) => ({
				...unit,
				weapons: unit.weapons.sort(),
			}));

		expect(sort(share(LIST, catalogue, moved))).toEqual(
			sort(matchList(LIST, catalogue)),
		);
	});

	it("says that something's missing once an update has removed it", () => {
		const [intercessors, ...others] = catalogue.units;
		const unarmed = {
			...catalogue,
			units: [
				...others.filter(({ name }) => name !== "Captain"),
				...(intercessors
					? [
							{
								...intercessors,
								weapons: intercessors.weapons.filter(
									({ name }) => name !== "Plasma Pistol",
								),
							},
						]
					: []),
			],
		};

		const shared = describeList(share(LIST, catalogue, unarmed));
		expect(shared.missing).toEqual(["Unknown unit", "Unknown unit"]);
		expect(shared.units[0]?.problems).toEqual([
			{ type: "unknown", name: "Unknown weapon" },
		]);
	});

	it("is short, and has nothing in it that apps cut off or change", () => {
		const code = shareList(OWN, matchList(LIST, catalogue), catalogue);

		expect(code.length).toBeLessThan(120);
		expect(code).toMatch(/^[0-9A-Za-z]+(?:[-_][0-9A-Za-z]+)+$/);
		expect(readListPath(getListPath(code))).toBe(code);
	});

	it("can't be opened if some of it is missing or different", () => {
		const code = shareList(OWN, matchList(LIST, catalogue), catalogue);

		for (let end = 0; end < code.length; end++) {
			expect(() => openList(code.slice(0, end), catalogue)).toThrow();
			const other = code[end] === "a" ? "b" : "a";
			const changed = code.slice(0, end) + other + code.slice(end + 1);
			expect(() => openList(changed, catalogue)).toThrow();
		}
		for (const broken of ["anything", "%20", `${code}.`, `${code}-`]) {
			expect(() => openList(broken, catalogue)).toThrow();
		}
	});

	it("is only an address with a code after /list/", () => {
		for (const path of ["/", "/list/", "/list/a/b", "/lists", "/fight/a"]) {
			expect(readListPath(path)).toBeUndefined();
		}
	});
});

/** Players keep links, so those that they shared with the first version have to open for good. */
describe("a link of the first version", () => {
	it("opens", () => {
		const code =
			"6gnOGHMlSn37LmrYaMH6V6o43W0bK3SOIW9A4cSM9Fn7Qijo3llO78GpOV9Q8WVfDO1a8-1XyGFiwsEJQ-gKHV57wh58zm1dC25kxA4_ziCS0Ior100211uzd-00030";

		expect(openList(code, catalogue)).toEqual({
			name: "Żółta armia",
			id: "k3x9a0bz",
			list: {
				about: ["Space Marines", "Gladius Task Force"],
				units: [
					{
						name: "Intercessor Squad",
						size: 5,
						items: [
							{ name: "Bolt Pistol", count: 5 },
							{ name: "Plasma Pistol", count: 1 },
							{ name: "Knives and Fists", count: 5 },
							{ name: "Bolt Rifle", count: 4 },
						],
						group: 0,
					},
					{
						name: "Captain",
						items: [
							{ name: "Master-crafted Bolter", count: 1 },
							{ name: "Крест", count: 1 },
						],
						enhancement: "Artificer Armour",
						group: 0,
					},
					{ name: "Primaris Ancient", items: [] },
				],
			},
		});
	});
});
