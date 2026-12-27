import { getPoints } from "@/battle/points";
import {
	getCandidates,
	getRankedArmies,
	getRankedBattle,
	type Ranking,
	rankCandidate,
	rankUnit,
	sortRankings,
} from "@/battle/ranking";
import { describeFight } from "@/battle/share";
import { EMPTY_BATTLE, setUnit } from "@/battle/sides";
import { getModelGroups, getTarget } from "@/battle/simulation";
import type { Battle, BattleUnit } from "@/battle/types";
import { createUnit } from "@/battle/unit";
import type { Unit } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import { getSave } from "@/simulation/resolve";
import type { TargetGroup } from "@/simulation/types";
import type { TargetChoice } from "./list";
import type { BestUnit, Target, TargetArmy, TargetModel } from "./types";

/** How many units of each army are listed for each type of attack. */
const LISTED = 5;
/**
 * A battle has five rounds, so a unit that takes more attacks than that isn't an answer to the target, however cheap
 * it is.
 */
const MOST_ATTACKS = 5;
/** A weapon is named if it does at least this share of the damage. */
const MAIN_SHARE = 0.1;
/** Every unit is played out this often at first, and the best ones again as often as the app does. */
const QUICK_RUNS = 1_000;
/** A unit only gets that closer look if chance can have kept it out of the list: it needed this much more at most. */
const CLOSE = 1.15;
/** Their few units cost more points than most battles have. */
const TITANS = "Adeptus Titanicus";

/** Finds the best units of every army against a target. The date is that of today, whether anything changed or not. */
export function describeTarget(
	{ id, article }: TargetChoice,
	units: Unit[],
	today: string,
): Target {
	const datasheets = new Map(units.map((unit) => [unit.id, unit]));
	const datasheet = datasheets.get(id);
	if (!datasheet) throw new Error(`There's no datasheet ${id}.`);

	const { name, faction } = datasheet;
	const defender = createUnit(datasheet, faction);
	const armies = getRankedArmies(units).filter((army) => army !== TITANS);
	return {
		id,
		name,
		phrase: getPhrase(name, article),
		army: faction,
		points: getPoints(defender) ?? 0,
		models: getKinds(defender),
		updated: today,
		armies: armies.map((army) => describeArmy(army, units)),
		units: armies.flatMap((army) =>
			getAttacks(defender).flatMap((battle) =>
				findBestUnits(battle, units, army).map((ranking) =>
					describeUnit(ranking, battle, army, datasheets),
				),
			),
		),
	};
}

/**
 * Shooting at a target, and fighting it after a charge, since that's how nearly every fight with a target of the
 * player's choice starts. Everything else is as in a new fight.
 */
function getAttacks(defender: BattleUnit): Battle[] {
	const shooting = setUnit(EMPTY_BATTLE, "defender", defender);
	return [
		shooting,
		{
			...shooting,
			attackType: "melee",
			situation: { ...shooting.situation, charged: true },
		},
	];
}

/** An army, with the one whose units it can take as well, if it's a chapter. */
function describeArmy(name: string, units: Unit[]): TargetArmy {
	const other = getCandidates(units, name).find(
		({ unit }) => unit.faction !== name,
	);
	return other ? { name, partOf: other.unit.faction } : { name };
}

/**
 * Finds the units of an army that destroy the defender of a battle with the fewest points, the best first. Those that
 * take too many attacks are left out, and so are those that a chapter shares with the other Space Marines, unless one
 * of its own characters leads them.
 */
export function findBestUnits(
	battle: Battle,
	units: Unit[],
	army: string,
): Ranking[] {
	const ranked = getRankedBattle(battle, units, army, battle.attackType);
	const isOwn = ({ faction }: Unit) => faction === army;
	const own = new Set(units.filter(isOwn).map(({ id }) => id));
	const candidates = getCandidates(units, army)
		.map(({ unit, characters }) => ({
			unit,
			characters: isOwn(unit) ? characters : characters.filter(isOwn),
		}))
		.filter(({ unit, characters }) => isOwn(unit) || characters.length > 0);

	const loadouts = new Map<string, BattleUnit>();
	const quick = sortRankings(
		candidates.flatMap((candidate) =>
			rankCandidate(ranked, candidate, army, loadouts, QUICK_RUNS),
		),
	);
	const varied = pickVaried(
		quick.filter(
			(ranking) =>
				isAnswer(ranking) && ranking.unit.parts.some(({ id }) => own.has(id)),
		),
	);
	const last = varied[LISTED - 1]?.needed ?? Number.POSITIVE_INFINITY;
	return sortRankings(
		varied
			.filter(({ needed }) => needed !== null && needed <= CLOSE * last)
			.flatMap(({ unit }) => rankUnit(ranked, unit) ?? []),
	)
		.filter(isAnswer)
		.slice(0, LISTED);
}

function isAnswer({ needed, points }: Ranking): boolean {
	return needed !== null && needed <= MOST_ATTACKS * (points ?? 0);
}

/**
 * Leaves out what's there already: each datasheet is only there once, whichever character it's with, and each named
 * character only once, whichever unit it's with.
 */
export function pickVaried(rankings: Ranking[]): Ranking[] {
	const used = new Set<string>();
	return rankings.filter(({ unit }) => {
		const ids = unit.parts
			.filter(
				({ keywords }, index) => index === 0 || keywords.includes("EPIC HERO"),
			)
			.map(({ id }) => id);
		if (ids.some((id) => used.has(id))) return false;
		for (const id of ids) used.add(id);
		return true;
	});
}

/** The weapons that do most of the damage, the one that does the most first. */
export function getMainWeapons({
	weapons,
	damage,
}: Pick<Ranking, "weapons" | "damage">): BestUnit["weapons"] {
	return [...weapons]
		.sort((a, b) => b.damage - a.damage)
		.filter(
			(weapon, place) => place === 0 || weapon.damage >= MAIN_SHARE * damage,
		)
		.map(({ name, count }) =>
			count === undefined ? { name } : { name, count },
		);
}

function describeUnit(
	ranking: Ranking,
	battle: Battle,
	army: string,
	datasheets: ReadonlyMap<string, Unit>,
): BestUnit {
	const { unit, points, needed } = ranking;
	return {
		army,
		type: battle.attackType,
		names: unit.parts.map(({ name }) => name),
		weapons: getMainWeapons(ranking),
		points: points ?? 0,
		needed: Math.round(needed ?? 0),
		fight: describeFight({ ...battle, attacker: unit }, datasheets, new Map()),
	};
}

/** The name of a target in a sentence. Names that start with an article of their own keep that one. */
export function getPhrase(name: string, article?: string): string {
	return article ? `${article} ${name}` : name.replace(/^The /, "the ");
}

/**
 * The kinds of models of a unit, each named after what most of them are. They have the characteristics that they fight
 * with: what the unit always has can change those of its datasheet, such as shields that give each model another wound.
 */
export function getKinds(unit: BattleUnit): TargetModel[] {
	const { groups, effects } = getTarget(unit);
	const names = new Map(
		getModelGroups(unit).map(({ id, model }) => [id, model.name]),
	);
	const kinds = new Map<string, TargetModel[]>();
	// The models that are lost last go first, such as a leader.
	for (const group of [...groups].reverse()) {
		const profile = getProfile(group, effects);
		const name = names.get(group.id) ?? "";
		const key = JSON.stringify(profile);
		kinds.set(key, [
			...(kinds.get(key) ?? []),
			{ name, count: group.models, ...profile },
		]);
	}
	return [...kinds.values()].map((kind) => ({
		...kind.reduce((most, model) => (model.count > most.count ? model : most)),
		count: kind.reduce((sum, { count }) => sum + count, 0),
	}));
}

/** The characteristics of some models in every fight. What only changes them now and then is left out. */
function getProfile(
	{ toughness, save, wounds, effects }: TargetGroup,
	shared: Effect[],
): Omit<TargetModel, "name" | "count"> {
	const own = [...effects, ...shared];
	const always = own.filter(({ when }) => !when);
	const [invulnerable] = own
		.flatMap((effect) => {
			// Some only work against shooting, such as those of Knights.
			const { attack, ...others } = effect.when ?? {};
			const isRare = Object.keys(others).length > 0;
			return effect.type === "invulnerable" && !isRare
				? [{ value: effect.value, attack }]
				: [];
		})
		.sort((a, b) => a.value - b.value);
	const [feelNoPain] = always
		.flatMap((effect) => (effect.type === "feelNoPain" ? [effect.value] : []))
		.sort((a, b) => a - b);
	return {
		toughness: always.reduce(
			(sum, effect) => (effect.type === "toughness" ? sum + effect.value : sum),
			toughness,
		),
		save: getSave(save, always),
		...(invulnerable && { invulnerable: invulnerable.value }),
		...(invulnerable?.attack && { invulnerableAgainst: invulnerable.attack }),
		wounds,
		...(feelNoPain && { feelNoPain }),
	};
}
