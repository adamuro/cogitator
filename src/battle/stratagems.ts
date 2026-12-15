import { isFor } from "@/catalogue/keywords";
import type {
	Ability,
	Detachment,
	Stratagem,
	StratagemVersion,
	Unit,
} from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { AttackType, Situation } from "@/simulation/types";
import { settleDice } from "./mortal-wounds";
import type {
	Battle,
	BattleAbility,
	BattleModel,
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
	/** The character that it's for, if the player selects one. */
	model?: BattleModel;
}

/**
 * The detachments that the army of a unit can use, including those that let other armies take it as an ally. Those of
 * the army that it was chosen from come first.
 */
export function getDetachments(
	unit: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
	detachments: Detachment[],
): Detachment[] {
	const main = unit.parts[0];
	const datasheet = main && !main.custom ? datasheets.get(main.id) : undefined;
	if (!datasheet) return [];

	const { armies, allyIn = [] } = datasheet;
	const usable = detachments.filter(
		({ id, army }) => armies.includes(army) || allyIn.includes(id),
	);
	const isChosen = ({ army }: Detachment) => army === unit.army;
	return [
		...usable.filter(isChosen),
		...usable.filter((detachment) => !isChosen(detachment)),
	];
}

/** The core stratagems and those of every detachment that can target a unit, or the characters attached to it. */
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
	const keywords = unit.parts.flatMap((part) => part.keywords);
	return [...stratagems.values()].filter((stratagem) =>
		isCore(stratagem) ? isFor(stratagem, keywords) : ids.has(stratagem.id),
	);
}

/** Whether every army can use a stratagem, whatever its detachment is. */
export function isCore({ detachment }: Stratagem): boolean {
	return detachment === undefined;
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

/**
 * The versions of these stratagems that change a unit's side of a fight. Those for a character are there once for each
 * of them.
 */
export function getStratagemOptions(
	unit: BattleUnit,
	stratagems: Stratagem[],
	side: Side,
	type: AttackType,
): StratagemOption[] {
	return stratagems
		.filter((stratagem) => canUse(stratagem, side, type))
		.flatMap((stratagem) => {
			// Versions that only differ for the other side are the same to this one.
			const seen = new Set<string>();
			return stratagem.versions.flatMap(
				({ cp }, version): StratagemOption[] => {
					const effects = getEffects(stratagem, version, side, type).map(
						(effect) => settleDice(unit, effect),
					);
					const key = JSON.stringify(effects);
					if (effects.length === 0 || seen.has(key)) return [];

					seen.add(key);
					const option = { stratagem, version, cp, effects };
					return stratagem.forCharacter
						? getCharacters(unit).map((model) => ({ ...option, model }))
						: [option];
				},
			);
		});
}

/** The models of a unit that are characters. Those of a custom unit are if its keywords say so. */
function getCharacters({ parts, models }: BattleUnit): BattleModel[] {
	const custom = parts.filter(
		(part) => part.custom && part.keywords.includes("CHARACTER"),
	);
	return models.filter(
		({ character, count, partId }) =>
			count > 0 && (character || custom.some(({ id }) => id === partId)),
	);
}

/** The stratagem as it's used once the player has chosen one of its options. */
export function chooseOption({
	stratagem,
	version,
	model,
}: StratagemOption): BattleStratagem {
	return { ...stratagem, version, ...(model && { model: model.id }) };
}

/** Whether an option is the stratagem that a side uses. */
export function isOptionUsed(
	{ stratagem, version, model }: StratagemOption,
	used: BattleStratagem | null,
): boolean {
	return (
		used?.id === stratagem.id &&
		used.version === version &&
		used.model === model?.id
	);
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

/** What the attacker's stratagem tells about the fight: a unit that uses Crushing Impact has charged. */
export function getImplied(
	stratagem: BattleStratagem | null,
	type: AttackType,
): Partial<Situation> {
	return isUsed(stratagem, "attacker", type) && stratagem.charged
		? { charged: true }
		: {};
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
	const model = unit.models.find((other) => other.id === stratagem.model);
	const partId = model?.partId ?? unit.parts[0]?.id ?? "";
	const abilities = getAbilities(versions[version], side).map(
		(ability, index): BattleAbility => ({
			...ability,
			...(model && { model: model.id, single: true }),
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
	unit: BattleUnit | null,
): BattleStratagem | null {
	if (!used) return null;
	const stratagem = usable.find(({ id }) => id === used.id);
	if (!stratagem) return null;

	const model = stratagem.forCharacter
		? unit && getCharacters(unit).find(({ id }) => id === used.model)
		: undefined;
	if (stratagem.forCharacter && !model) return null;

	const version = Math.min(used.version, stratagem.versions.length - 1);
	const fresh = { ...stratagem, version, ...(model && { model: model.id }) };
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
