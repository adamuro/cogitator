import type { Unit, Weapon } from "@/catalogue/types";
import type { BattleUnit } from "../types";

const PROFILE = {
	attacks: "2",
	skill: 3,
	strength: 4,
	ap: 1,
	damage: "1",
	keywords: [],
};

export function createWeapon(weapon: Partial<Weapon> = {}): Weapon {
	return {
		name: "Rifle",
		type: "ranged",
		profiles: [PROFILE],
		used: [1],
		replaces: [],
		...weapon,
	};
}

/** Five models with a rifle and a knife, unless told otherwise. */
export function createSquad(unit: Partial<Unit> = {}): Unit {
	return {
		id: "squad",
		name: "Squad",
		faction: "Faction",
		armies: ["Faction"],
		points: [
			{ models: 5, cost: 80 },
			{ models: 10, cost: 150 },
		],
		keywords: ["INFANTRY"],
		models: [
			{
				name: "Trooper",
				count: 5,
				maxCount: 10,
				toughness: 4,
				wounds: 2,
				save: 3,
			},
		],
		weapons: [createWeapon(), createWeapon({ name: "Knife", type: "melee" })],
		abilities: [],
		leads: [],
		stratagems: [],
		...unit,
	};
}

export function createLeader(unit: Partial<Unit> = {}): Unit {
	return createSquad({
		id: "leader",
		name: "Leader",
		keywords: ["INFANTRY", "CHARACTER"],
		models: [
			{
				name: "Leader",
				count: 1,
				maxCount: 1,
				toughness: 5,
				wounds: 5,
				save: 2,
				invulnerable: 4,
				character: true,
			},
		],
		weapons: [createWeapon({ name: "Relic blade", type: "melee" })],
		leads: ["squad"],
		...unit,
	});
}

export function getWeapon(unit: BattleUnit, name: string, type?: string) {
	const weapon = unit.weapons.find(
		(other) => other.name === name && (!type || other.type === type),
	);
	if (!weapon) throw new Error(`The unit has no ${name}.`);

	return weapon;
}
