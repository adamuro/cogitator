import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "@jest/globals";
import { readList } from "../read";
import { isYellowscribeCode } from "../yellowscribe";

/** A roster as BattleScribe and New Recruit save it, with a captain and a squad, and the rules text left out. */
const ROSTER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<roster id="r1" name="Night Watch &amp; Friends" gameSystemName="Warhammer 40,000" xmlns="http://www.battlescribe.net/schema/rosterSchema">
  <costs><cost name="pts" typeId="points" value="175.0"/></costs>
  <forces>
    <force id="f1" name="Army Roster" catalogueName="Imperium - Adeptus Astartes - Space Marines">
      <selections>
        <selection id="s1" name="Battle Size" type="upgrade" number="1">
          <selections>
            <selection id="s2" name="Strike Force (2000 Point limit)" type="upgrade" number="1"/>
          </selections>
        </selection>
        <selection id="s3" name="Detachment" type="upgrade" number="1">
          <selections>
            <selection id="s4" name="Gladius Task Force" type="upgrade" number="1"/>
          </selections>
        </selection>
        <!-- A character is a single model. -->
        <selection id="s5" name="Captain" type="model" number="1">
          <costs><cost name="pts" typeId="points" value="85.0"/></costs>
          <selections>
            <selection id="s6" name="Warlord" type="upgrade" number="1"/>
            <selection id="s7" name="Artificer Armour" type="upgrade" number="1" group="Enhancements">
              <costs><cost name="pts" typeId="points" value="10.0"/></costs>
            </selection>
            <selection id="s8" name="Pistol" type="upgrade" number="1">
              <profiles>
                <profile name="Bolt pistol" typeName="Ranged Weapons"><characteristics><characteristic name="A">1</characteristic></characteristics></profile>
              </profiles>
            </selection>
            <selection id="s9" name="Master-crafted power weapon" type="upgrade" number="1">
              <profiles>
                <profile name="➤ Master-crafted power weapon - strike" typeName="Melee Weapons"/>
                <profile name="➤ Master-crafted power weapon - sweep" typeName="Melee Weapons"/>
              </profiles>
            </selection>
          </selections>
        </selection>
        <selection id="s10" name="Intercessor Squad" type="unit" number="1">
          <costs><cost name="pts" typeId="points" value="80.0"/></costs>
          <selections>
            <selection id="s11" name="Intercessor Sergeant" type="model" number="1">
              <selections>
                <selection id="s12" name="Plasma pistol" type="upgrade" number="1">
                  <profiles><profile name="➤ Plasma pistol - standard" typeName="Ranged Weapons"/></profiles>
                </selection>
                <selection id="s13" name="None" type="upgrade" number="1"/>
              </selections>
            </selection>
            <selection id="s14" name="Intercessor" type="model" number="4">
              <profiles><profile name="Knives and fists" typeName="Melee Weapons"/></profiles>
              <selections>
                <selection id="s15" name="Bolt rifle" type="upgrade" number="4">
                  <profiles><profile name="Bolt rifle" typeName="Ranged Weapons"/></profiles>
                </selection>
              </selections>
            </selection>
          </selections>
        </selection>
      </selections>
    </force>
  </forces>
</roster>`;

/** What the roster has, however it's saved. */
const ROSTER_LIST = {
	name: "Night Watch & Friends",
	about: [
		"Imperium - Adeptus Astartes - Space Marines",
		"Strike Force (2000 Point limit)",
		"Gladius Task Force",
	],
	units: [
		{
			name: "Captain",
			points: 95,
			size: 1,
			enhancement: "Artificer Armour",
			items: [
				{ name: "Warlord", count: 1 },
				{ name: "Pistol", count: 1, alias: "Bolt pistol" },
				{ name: "Master-crafted power weapon", count: 1 },
			],
		},
		{
			name: "Intercessor Squad",
			points: 80,
			size: 5,
			items: [
				{
					name: "Intercessor Sergeant",
					count: 1,
					items: [{ name: "Plasma pistol", count: 1 }],
				},
				{
					name: "Intercessor",
					count: 4,
					items: [
						{ name: "Knives and fists", count: 4 },
						{ name: "Bolt rifle", count: 4 },
					],
				},
			],
		},
	],
};

/** A zip archive of one file, as a .rosz file is, with the file deflated or only stored. */
function zip(name: string, text: string, isDeflated = true): Uint8Array {
	const fileName = Buffer.from(name);
	const content = Buffer.from(text);
	const data = isDeflated ? deflateRawSync(content) : content;
	const method = isDeflated ? 8 : 0;

	const local = Buffer.alloc(30);
	local.writeUInt32LE(0x04034b50, 0);
	local.writeUInt16LE(20, 4);
	local.writeUInt16LE(method, 8);
	local.writeUInt32LE(data.length, 18);
	local.writeUInt32LE(content.length, 22);
	local.writeUInt16LE(fileName.length, 26);
	const file = Buffer.concat([local, fileName, data]);

	const entry = Buffer.alloc(46);
	entry.writeUInt32LE(0x02014b50, 0);
	entry.writeUInt16LE(20, 4);
	entry.writeUInt16LE(20, 6);
	entry.writeUInt16LE(method, 10);
	entry.writeUInt32LE(data.length, 20);
	entry.writeUInt32LE(content.length, 24);
	entry.writeUInt16LE(fileName.length, 28);
	const directory = Buffer.concat([entry, fileName]);

	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(1, 8);
	end.writeUInt16LE(1, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(file.length, 16);
	return new Uint8Array(Buffer.concat([file, directory, end]));
}

describe("rosters", () => {
	it("are read from .ros files", async () => {
		expect(await readList(ROSTER)).toEqual(ROSTER_LIST);
	});

	it("are read from .rosz files", async () => {
		expect(await readList(zip("Night Watch.ros", ROSTER))).toEqual(ROSTER_LIST);
		expect(await readList(zip("Night Watch.ros", ROSTER, false))).toEqual(
			ROSTER_LIST,
		);
	});

	it("are read from files with a byte order mark", async () => {
		const bytes = new TextEncoder().encode(`\uFEFF${ROSTER}`);

		expect(await readList(bytes)).toEqual(ROSTER_LIST);
	});

	it("are read from the JSON of New Recruit", async () => {
		const weapon = (name: string, profile = name) => ({
			name,
			type: "upgrade",
			number: 1,
			profiles: [{ name: profile, typeName: "Ranged Weapons" }],
		});
		const json = {
			roster: {
				name: "Night Watch",
				forces: [
					{
						catalogueName: "Imperium - Adeptus Astartes - Space Marines",
						selections: [
							{
								name: "Detachment",
								type: "upgrade",
								selections: [{ name: "Gladius Task Force", type: "upgrade" }],
							},
							{
								name: "Captain",
								type: "model",
								number: 1,
								costs: [{ name: "pts", value: 85 }],
								selections: [
									{
										name: "Artificer Armour",
										type: "upgrade",
										group: "Enhancements",
										costs: [{ name: "pts", value: 10 }],
									},
									weapon("Master-crafted bolter"),
								],
							},
						],
					},
				],
			},
		};

		expect(await readList(JSON.stringify(json))).toEqual({
			name: "Night Watch",
			about: [
				"Imperium - Adeptus Astartes - Space Marines",
				"Gladius Task Force",
			],
			units: [
				{
					name: "Captain",
					points: 95,
					size: 1,
					enhancement: "Artificer Armour",
					items: [{ name: "Master-crafted bolter", count: 1 }],
				},
			],
		});
	});
});

describe("lists of Yellowscribe", () => {
	const army = {
		edition: "11e",
		order: ["guard", "captain"],
		armyData: {
			captain: {
				name: "Captain",
				factionKeywords: ["Adeptus Astartes"],
				abilities: { "Artificer Armour": {}, "Rites of Battle": {} },
				models: {
					models: {
						a1: {
							name: "Captain",
							number: 1,
							weapons: [
								{ name: "Bolt pistol", number: 1 },
								{ name: "Master-crafted power weapon - strike", number: 1 },
								{ name: "Master-crafted power weapon - sweep", number: 1 },
							],
						},
					},
					totalNumberOfModels: 1,
				},
			},
			guard: {
				name: "Custodian Guard",
				factionKeywords: ["Adeptus Custodes"],
				abilities: {},
				models: {
					models: {
						b1: {
							name: "Custodian Guard w/ Guardian spear",
							number: 3,
							weapons: [
								{ name: "Guardian spear (ranged)", number: 1 },
								{ name: "Guardian spear (melee)", number: 1 },
							],
						},
						b2: {
							name: "Custodian Guard",
							number: 1,
							weapons: [{ name: "Sentinel blade (melee)", number: 1 }],
						},
					},
					totalNumberOfModels: 4,
				},
			},
		},
	};

	it("have the units in their order, with their weapons and abilities", async () => {
		expect(await readList(JSON.stringify(army))).toEqual({
			about: ["Adeptus Custodes", "Adeptus Astartes"],
			units: [
				{
					name: "Custodian Guard",
					size: 4,
					items: [
						{
							name: "Custodian Guard",
							count: 3,
							items: [{ name: "Guardian spear", count: 3 }],
						},
						{
							name: "Custodian Guard",
							count: 1,
							items: [{ name: "Sentinel blade", count: 1 }],
						},
					],
				},
				{
					name: "Captain",
					size: 1,
					items: [
						{
							name: "Captain",
							count: 1,
							items: [
								{ name: "Bolt pistol", count: 1 },
								{ name: "Master-crafted power weapon", count: 1 },
							],
						},
					],
					abilities: ["Artificer Armour", "Rites of Battle"],
				},
			],
		});
	});

	it("are kept under codes", () => {
		expect(isYellowscribeCode("1a2b3c4d")).toBe(true);
		expect(isYellowscribeCode(" 1A2B3C4D ")).toBe(true);
		expect(isYellowscribeCode("1a2b3c4")).toBe(false);
		expect(isYellowscribeCode("1a2b3c4g")).toBe(false);
		expect(isYellowscribeCode("Captain")).toBe(false);
	});
});

describe("what isn't a list", () => {
	it("is refused", async () => {
		await expect(readList("")).rejects.toThrow("The list has no units.");
		await expect(readList("Just a few words")).rejects.toThrow(
			"The list has no units.",
		);
		await expect(readList('{"name": "Night Watch"}')).rejects.toThrow(
			"The file isn't a list.",
		);
		await expect(readList("<html><body/></html>")).rejects.toThrow(
			"The file isn't a roster.",
		);
		await expect(
			readList(new Uint8Array([0x50, 0x4b, 3, 4, 0])),
		).rejects.toThrow("The file isn't a zip archive.");
	});
});
