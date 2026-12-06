import { type ColorSlots, getColor } from "@/battle/colors";
import { getWeaponName } from "@/battle/unit";
import type { BattleAnalysis } from "@/hooks/analysis";
import type { AttackingWeapon, WeaponResult } from "@/simulation/types";

/** The result of a weapon, together with everything that the charts show about it. */
export interface WeaponSummary extends WeaponResult {
	name: string;
	color: string;
	weapon: AttackingWeapon;
}

export function getWeaponSummaries(
	{ battle, fight, result }: BattleAnalysis,
	colors: ColorSlots,
): WeaponSummary[] {
	return fight.attack.weapons.flatMap((weapon, index) => {
		const owned = battle.attacker?.weapons.find(({ id }) => id === weapon.id);
		const weaponResult = result.weapons[index];
		if (!battle.attacker || !owned || !weaponResult) return [];

		return {
			...weaponResult,
			weapon,
			name: getWeaponName(battle.attacker, owned),
			color: getColor(colors, weapon.id),
		};
	});
}
