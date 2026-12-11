import { expect, test } from "@jest/globals";
import { simulate } from "@/simulation/simulate";
import { NO_DETACHMENTS } from "../detachments";
import { getPoints, getPointsLost } from "../points";
import { getFight, NO_SITUATION } from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import {
	attachUnit,
	createCustomUnit,
	createUnit,
	setModelCount,
} from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const squad = createUnit(createSquad());
const [trooper] = squad.models;

test("units cost as much as the smallest size with enough room", () => {
	const points = [5, 6, 10, 12].map(
		(count) => trooper && getPoints(setModelCount(squad, trooper, count)),
	);
	expect(points).toEqual([80, 150, 150, 150]);
});

test("attached characters cost extra", () => {
	const leader = createLeader({ points: [{ models: 1, cost: 70 }] });
	expect(getPoints(attachUnit(squad, leader))).toBe(150);
});

test("the price of custom units isn't known", () => {
	expect(getPoints(createCustomUnit("Custom"))).toBeNull();
});

test("wounded models are worth less", () => {
	const profile = { attacks: "1", strength: 20, ap: 6, damage: "1" };
	const weapons = [
		createWeapon({ profiles: [{ ...profile, keywords: ["TORRENT"] }] }),
	];
	const fight = getFight({
		attacker: createUnit(createSquad({ weapons })),
		defender: squad,
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
	});
	if (!fight) throw new Error("The fight can't start.");

	// Five attacks that wound on a 2+, against a unit with ten wounds.
	const lost = getPointsLost(squad, simulate(fight));
	expect(lost).toBeCloseTo((5 * (5 / 6) * 80) / 10, 0);
});
