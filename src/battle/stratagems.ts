import { isFor, isNamed } from "@/catalogue/keywords";
import type {
	Ability,
	Detachment,
	Stratagem,
	StratagemVersion,
	Unit,
} from "@/catalogue/types";
import { isForAttack } from "@/simulation/effects";
import type { AttackType, Situation } from "@/simulation/types";
import {
	getHolders,
	getPartKeywords,
	isSwitchable,
	type Switchable,
	toAbilities,
	type UnitRule,
} from "./detachments";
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
	/** Those that change this type of attack, for the weapons that the unit has if they're about some. */
	abilities: Pick<Ability, "effects" | "weapon">[];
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
	return [...stratagems.values()].filter(
		(stratagem) =>
			(isCore(stratagem) || ids.has(stratagem.id)) &&
			isFor(stratagem, keywords),
	);
}

/** Whether every army can use a stratagem, whatever its detachment is. */
export function isCore({ detachment }: Stratagem): boolean {
	return detachment === undefined;
}

/**
 * Whether a side can use a stratagem for this type of attack, or for any without one, in the turn that the attack
 * happens in.
 */
export function canUse(
	{ attacks, turn }: Stratagem,
	side: Side,
	type?: AttackType,
): boolean {
	return attacks.some((attack) => {
		if (type && attack !== type) return false;
		// Both players' units fight in every turn, but they only shoot in their own.
		if (attack === "melee" || turn === "either") return true;
		return turn === (side === "attacker" ? "own" : "opponent");
	});
}

/**
 * The versions of these stratagems that are for a unit and change its side of a fight. Those for a character are there
 * once for each of them.
 * @param type Missing for a defender that's attacked in both ways.
 */
export function getStratagemOptions(
	unit: BattleUnit,
	stratagems: Stratagem[],
	side: Side,
	type?: AttackType,
): StratagemOption[] {
	return stratagems
		.filter((stratagem) => canUse(stratagem, side, type))
		.flatMap((stratagem) => {
			// Versions that only differ for the other side are the same to this one.
			const seen = new Set<string>();
			return stratagem.versions.flatMap((details, version) => {
				const abilities = getRules(unit, details)
					.filter((rule) => isSwitchable(rule, ABILITY_SIDES[side], type))
					.flatMap((rule) => getChange(unit, rule, type));
				const key = JSON.stringify(abilities);
				if (abilities.length === 0 || seen.has(key)) return [];

				seen.add(key);
				const option = { stratagem, version, cp: details.cp, abilities };
				return stratagem.forCharacter
					? getCharacters(unit).map((model) => ({ ...option, model }))
					: [option];
			});
		});
}

/** What a stratagem does for a unit, and for which of its parts. */
type StratagemRule = Omit<UnitRule<Switchable>, "source">;

/** What a version of a stratagem does for a unit, which is nothing if it's for units with other keywords. */
function getRules(
	unit: BattleUnit,
	version: StratagemVersion | undefined,
): StratagemRule[] {
	const keywords = getPartKeywords(unit, []);
	if (!version || !isFor(version, [...keywords.values()].flat())) return [];

	return version.abilities.flatMap((ability, index) => {
		const parts = getHolders(unit, ability, keywords);
		return parts.length > 0 ? { index, ability, parts, active: true } : [];
	});
}

/** What a rule does to this type of attack, for the weapons that the unit has if it's about some. */
function getChange(
	unit: BattleUnit,
	{ ability, parts: [part] }: StratagemRule,
	type?: AttackType,
): StratagemOption["abilities"] {
	const weapon = ability.weapon
		?.split("/")
		.filter((name) =>
			unit.weapons.some(({ name: own, profiles }) =>
				profiles.some((profile) => isNamed(name, own, profile.name)),
			),
		)
		.join("/");
	if (weapon === "") return [];

	const effects = ability.effects
		.filter((effect) => isForAttack(effect, type))
		.map((effect) => settleDice(unit, effect, part?.id));
	return [{ effects, ...(weapon && { weapon }) }];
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
 * Whether the stratagem that a side uses changes this type of attack, or any without one. It's kept for when the type
 * of attack changes back.
 */
export function isUsed(
	stratagem: BattleStratagem | null,
	side: Side,
	type?: AttackType,
): stratagem is BattleStratagem {
	if (!stratagem || !canUse(stratagem, side, type)) return false;
	const { abilities = [] } = stratagem.versions[stratagem.version] ?? {};
	return abilities.some((ability) =>
		isSwitchable({ ability }, ABILITY_SIDES[side], type),
	);
}

/**
 * What the attacker's stratagem tells about the fight: a unit that uses Crushing Impact has charged, and Explosives are
 * neither for units that are engaged nor for use against them.
 */
export function getImplied(
	stratagem: BattleStratagem | null,
	type: AttackType,
): Partial<Situation> {
	if (!isUsed(stratagem, "attacker", type)) return {};
	const { charged, engaged } = stratagem;
	return {
		...(charged && { charged }),
		...(engaged !== undefined && { attackerEngaged: engaged }),
		...(engaged === false && { targetEngaged: false }),
	};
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
	const abilities = getRules(unit, versions[version]).flatMap(
		(rule): BattleAbility[] =>
			model
				? [
						{
							...rule.ability,
							id: `${id}-${rule.index}`,
							partId: model.partId,
							model: model.id,
							single: true,
							active: true,
						},
					]
				: toAbilities(unit, rule, id),
	);
	return { ...unit, abilities: [...unit.abilities, ...abilities] };
}

/**
 * Keeps the stratagem if the unit can still use it, with its latest rules. If the version that it used is for other
 * units now, such as once a character has left it, it uses the first one that it can.
 */
export function refreshStratagem(
	used: BattleStratagem | null,
	usable: Stratagem[],
	unit: BattleUnit | null,
): BattleStratagem | null {
	if (!used || !unit) return null;
	const stratagem = usable.find(({ id }) => id === used.id);
	if (!stratagem) return null;

	const model = stratagem.forCharacter
		? getCharacters(unit).find(({ id }) => id === used.model)
		: undefined;
	if (stratagem.forCharacter && !model) return null;

	const canUseVersion = (version?: StratagemVersion) =>
		getRules(unit, version).length > 0;
	const version = canUseVersion(stratagem.versions[used.version])
		? used.version
		: stratagem.versions.findIndex(canUseVersion);
	if (version === -1) return null;

	const fresh = { ...stratagem, version, ...(model && { model: model.id }) };
	return JSON.stringify(fresh) === JSON.stringify(used) ? used : fresh;
}
