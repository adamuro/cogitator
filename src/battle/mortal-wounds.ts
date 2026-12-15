import type { Effect } from "@/simulation/effects";
import type { AttackingWeapon, AttackType } from "@/simulation/types";
import type { BattleAbility, BattleUnit } from "./types";

/** Works out how many dice a rule rolls for mortal wounds, if that depends on the models of the unit. */
export function settleDice(unit: BattleUnit, effect: Effect): Effect {
	return effect.type === "mortalWounds"
		? { ...effect, dice: countDice(unit, effect.dice) }
		: effect;
}

function countDice(
	{ models }: BattleUnit,
	dice: Extract<Effect, { type: "mortalWounds" }>["dice"],
): number {
	const present = models.filter(({ count }) => count > 0);
	switch (dice) {
		case "models":
			return present.reduce((sum, { count }) => sum + count, 0);
		case "toughness":
			return Math.max(0, ...present.map(({ toughness }) => toughness));
		default:
			return dice;
	}
}

/**
 * Returns the rules of a unit that inflict mortal wounds, such as Explosives, as attacks of their own that go with its
 * weapons. Each of their dice is an attack.
 */
export function getMortalWounds(
	unit: BattleUnit,
	abilities: BattleAbility[],
	type: AttackType,
): AttackingWeapon[] {
	if (unit.models.every(({ count }) => count === 0)) return [];

	return abilities.flatMap(({ id, name, effects }) =>
		effects.flatMap((effect): AttackingWeapon | [] => {
			if (effect.type !== "mortalWounds") return [];
			const { value: roll, max, backfire, when } = effect;
			if (when?.attack && when.attack !== type) return [];

			return {
				id,
				type,
				count: 1,
				profile: {
					name,
					attacks: `${countDice(unit, effect.dice)}`,
					strength: 0,
					ap: 0,
					damage: "1",
					keywords: [],
				},
				effects: [],
				mortalWounds: {
					name,
					roll,
					...(max && { max }),
					...(backfire && { backfire }),
					...(when?.target && { target: when.target }),
				},
			};
		}),
	);
}

/**
 * The wounds that a unit loses on average to rules that can hurt it too, such as Crushing Impact, by their names. The
 * most that it can lose makes no visible difference to that.
 */
export function getBackfires(weapons: AttackingWeapon[]): [string, number][] {
	return weapons.flatMap(({ profile, mortalWounds }): [string, number][] =>
		mortalWounds?.backfire
			? [
					[
						mortalWounds.name,
						(Number(profile.attacks) * mortalWounds.backfire) / 6,
					],
				]
			: [],
	);
}
