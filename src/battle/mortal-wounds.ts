import { isNamed } from "@/catalogue/keywords";
import { averageDice, parseDice } from "@/simulation/dice";
import type { Effect } from "@/simulation/effects";
import type { AttackingWeapon, AttackType } from "@/simulation/types";
import type { BattleAbility, BattleUnit } from "./types";

type MortalWoundsEffect = Extract<Effect, { type: "mortalWounds" }>;

/**
 * Works out how many dice a rule rolls for mortal wounds, if that depends on the models of the unit.
 * @param partId The part of the unit that has the rule.
 */
export function settleDice(
	unit: BattleUnit,
	effect: Effect,
	partId = unit.parts[0]?.id,
): Effect {
	return effect.type === "mortalWounds" && effect.dice !== "targets"
		? { ...effect, dice: countDice(unit, effect.dice, partId) }
		: effect;
}

/** @param partId The part of the unit that has the rule. */
function countDice(
	{ models }: BattleUnit,
	dice: MortalWoundsEffect["dice"],
	partId?: string,
): number {
	const present = models.filter(({ count }) => count > 0);
	const own = present.filter((model) => model.partId === partId);
	const countAll = (counted: typeof models) =>
		counted.reduce((sum, { count }) => sum + count, 0);
	switch (dice) {
		case "models":
			return countAll(present);
		case "part":
			return countAll(own);
		case "toughness":
			return Math.max(0, ...present.map(({ toughness }) => toughness));
		case "wounds":
			return Math.max(0, ...own.map(({ wounds }) => wounds));
		case "targets":
			return 1;
		default:
			return dice;
	}
}

/**
 * Returns the rules of a unit that inflict mortal wounds, such as Explosives, as attacks of their own that go before or
 * after those of its weapons. Each of their dice is an attack.
 * @param weapons The weapons that the unit attacks with. Some rules are about one of them, or need them to hit.
 */
export function getMortalWounds(
	unit: BattleUnit,
	abilities: BattleAbility[],
	type: AttackType,
	weapons: AttackingWeapon[],
): Record<"before" | "after", AttackingWeapon[]> {
	const found: Record<"before" | "after", AttackingWeapon[]> = {
		before: [],
		after: [],
	};
	if (unit.models.every(({ count }) => count === 0)) return found;

	for (const { id, name, effects, partId, weapon } of abilities) {
		const named = unit.weapons.filter(
			({ name }) => weapon && isNamed(weapon, name),
		);
		const users = weapons.filter(
			(other) => !weapon || named.some((own) => own.id === other.id),
		);
		for (const effect of effects) {
			if (effect.type !== "mortalWounds") continue;
			const { when, after } = effect;
			const dice = countDice(unit, effect.dice, partId);
			const isUseless =
				dice === 0 ||
				(when?.attack && when.attack !== type) ||
				((weapon || after === "hits") && users.length === 0);
			if (isUseless) continue;

			found[after ? "after" : "before"].push({
				id,
				type,
				count: 1,
				profile: {
					name,
					attacks: `${dice}`,
					strength: 0,
					ap: 0,
					damage: "1",
					keywords: effect.keywords ?? [],
				},
				effects: [],
				mortalWounds: {
					name,
					...getResults(effect),
					...(effect.dice === "targets" && { isPerTarget: true }),
					...(after === "hits" && {
						hitBy: [...new Set(users.map((user) => user.id))],
					}),
					...(when && {
						when: { target: when.target, situation: when.situation },
					}),
				},
			});
		}
	}
	return found;
}

/** What the dice of a rule inflict, on the target and on the unit itself. */
function getResults({
	value,
	wounds = "1",
	more = [],
	max,
	backfire,
	ownWounds = "1",
}: MortalWoundsEffect) {
	return {
		results: [
			{ roll: value, wounds },
			...more.map(({ value: roll, wounds }) => ({ roll, wounds })),
		],
		...(max && { max }),
		...(backfire && { backfire: { roll: backfire, wounds: ownWounds } }),
	};
}

/**
 * The wounds that a unit loses on average to rules that can hurt it too, such as Crushing Impact, by their names. The
 * most that it can lose makes no visible difference to that.
 */
export function getBackfires(weapons: AttackingWeapon[]): [string, number][] {
	return weapons.flatMap(({ profile, mortalWounds }): [string, number][] => {
		if (!mortalWounds?.backfire) return [];
		const { roll, wounds } = mortalWounds.backfire;
		const average = averageDice(parseDice(wounds));
		return [
			[mortalWounds.name, (Number(profile.attacks) * roll * average) / 6],
		];
	});
}
