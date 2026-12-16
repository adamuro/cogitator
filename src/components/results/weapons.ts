import { type ColorSlots, getColor } from "@/battle/colors";
import { armUnit } from "@/battle/simulation";
import { getWeaponName } from "@/battle/unit";
import type { BattleAnalysis } from "@/hooks/analysis";
import type { AttackingWeapon, WeaponResult } from "@/simulation/types";

/** The result of a weapon, or of a rule like Explosives, together with everything that the charts show about it. */
export interface WeaponSummary extends WeaponResult {
	name: string;
	color: string;
	/**
	 * All of the weapon, with the rules of most of it: some of the models can use it with wargear, such as
	 * a weapon support system.
	 */
	weapon: AttackingWeapon;
}

export function getWeaponSummaries(
	{ battle, fight, result }: BattleAnalysis,
	colors: ColorSlots,
): WeaponSummary[] {
	const attacker =
		battle.attacker &&
		armUnit(battle.attacker, battle.attackType, fight.attack.situation);
	return result.weapons.flatMap((weaponResult) => {
		const shares = fight.attack.weapons.filter(
			({ id }) => id === weaponResult.id,
		);
		const [most] = [...shares].sort((a, b) => b.count - a.count);
		const owned = attacker?.weapons.find(({ id }) => id === weaponResult.id);
		const name =
			most?.mortalWounds?.name ??
			(attacker && owned && getWeaponName(attacker, owned));
		if (!most || !name) return [];

		return {
			...weaponResult,
			weapon: {
				...most,
				count: shares.reduce((sum, { count }) => sum + count, 0),
			},
			name,
			color: getColor(colors, weaponResult.id),
		};
	});
}
