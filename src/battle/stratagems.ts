import type {
	Ability,
	Detachment,
	Stratagem,
	StratagemVersion,
	Unit,
} from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import type {
	Battle,
	BattleAbility,
	BattleStratagem,
	BattleUnit,
	Side,
} from "./types";

export const NO_STRATAGEMS: Battle["stratagems"] = {
	attacker: null,
	defender: null,
};

/** The abilities of a stratagem that change each side of a fight. */
const ABILITY_SIDES: Record<Side, Ability["side"]> = {
	attacker: "attack",
	defender: "defence",
};

/** A version of a stratagem that a side can use, with what it does to that side of the fight. */
export interface StratagemOption {
	stratagem: Stratagem;
	version: number;
	cp: number;
	effects: Effect[];
}

/** The detachments that the army of a unit can use, including the armies that take it as an ally. */
export function getDetachments(
	unit: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
	detachments: Detachment[],
): Detachment[] {
	const main = unit.parts[0];
	const datasheet = main && !main.custom ? datasheets.get(main.id) : undefined;
	if (!datasheet) return [];

	const armies = [...datasheet.armies, ...(datasheet.allyOf ?? [])];
	return detachments.filter(({ army }) => armies.includes(army));
}

/** The stratagems of every detachment that can target a unit, or the characters attached to it. */
export function getUnitStratagems(
	unit: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): Stratagem[] {
	const ids = new Set(
		unit.parts.flatMap((part) =>
			part.custom ? [] : (datasheets.get(part.id)?.stratagems ?? []),
		),
	);
	return [...stratagems.values()].filter(({ id }) => ids.has(id));
}

/** Whether a side can use a stratagem for this type of attack, in the turn that it happens in. */
export function canUse(
	{ attacks, turn }: Stratagem,
	side: Side,
	type: AttackType,
): boolean {
	if (!attacks.includes(type)) return false;
	// Both players' units fight in every turn, but they only shoot in their own.
	if (type === "melee" || turn === "either") return true;
	return turn === (side === "attacker" ? "own" : "opponent");
}

/** The versions of these stratagems that change one side of a fight. */
export function getStratagemOptions(
	stratagems: Stratagem[],
	side: Side,
	type: AttackType,
): StratagemOption[] {
	return stratagems
		.filter((stratagem) => canUse(stratagem, side, type))
		.flatMap((stratagem) => {
			// Versions that only differ for the other side are the same to this one.
			const seen = new Set<string>();
			return stratagem.versions.flatMap(({ cp }, version) => {
				const effects = getEffects(stratagem, version, side, type);
				const key = JSON.stringify(effects);
				if (effects.length === 0 || seen.has(key)) return [];

				seen.add(key);
				return { stratagem, version, cp, effects };
			});
		});
}

/**
 * Whether the stratagem that a side uses changes this type of attack. It's kept for when the type of attack
 * changes back.
 */
export function isUsed(
	stratagem: BattleStratagem | null,
	side: Side,
	type: AttackType,
): stratagem is BattleStratagem {
	return (
		!!stratagem &&
		canUse(stratagem, side, type) &&
		getEffects(stratagem, stratagem.version, side, type).length > 0
	);
}

/** Adds what the stratagem that a side uses does, as active abilities of the unit. */
export function addStratagem(
	unit: BattleUnit,
	stratagem: BattleStratagem | null,
	side: Side,
	type: AttackType,
): BattleUnit {
	if (!isUsed(stratagem, side, type)) return unit;

	const { id, versions, version } = stratagem;
	const partId = unit.parts[0]?.id ?? "";
	const abilities = getAbilities(versions[version], side).map(
		(ability, index): BattleAbility => ({
			...ability,
			id: `${id}-${index}`,
			partId,
			active: true,
		}),
	);
	return { ...unit, abilities: [...unit.abilities, ...abilities] };
}

/** Keeps the stratagem if the unit can still use it, with its latest rules. */
export function refreshStratagem(
	used: BattleStratagem | null,
	usable: Stratagem[],
): BattleStratagem | null {
	if (!used) return null;
	const stratagem = usable.find(({ id }) => id === used.id);
	if (!stratagem) return null;

	const version = Math.min(used.version, stratagem.versions.length - 1);
	const fresh = { ...stratagem, version };
	return JSON.stringify(fresh) === JSON.stringify(used) ? used : fresh;
}

function getAbilities(
	version: StratagemVersion | undefined,
	side: Side,
): Ability[] {
	return (version?.abilities ?? []).filter(
		(ability) => ability.side === ABILITY_SIDES[side],
	);
}

function getEffects(
	{ versions }: Stratagem,
	version: number,
	side: Side,
	type: AttackType,
): Effect[] {
	return getAbilities(versions[version], side)
		.flatMap(({ effects }) => effects)
		.filter(({ when }) => !when?.attack || when.attack === type);
}
