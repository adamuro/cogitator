import { parseKeyword } from "@/simulation/keywords";
import type { Ability, Catalogue } from "../types";
import { normaliseName } from "./text";

export interface Rule {
	/** Whose it is, such as "Obliterators (Chaos Space Marines)", or one of SHARED. */
	owner: string;
	name: string;
}

/** A rule that isn't as it was in an older version of the catalogue. */
export interface RuleChange extends Rule {
	/** What it did, which is nothing if only its name matters, such as "Miracle dice". Missing if it wasn't counted. */
	before?: Ability[];
	/** What it does now. Missing if it isn't counted any more. */
	after?: Ability[];
}

export interface RuleChanges {
	/** Rules that do less than before, which often means that the import doesn't understand their new wording. */
	lost: RuleChange[];
	/** Rules that do something else, and those that have come or gone although their unit or detachment hasn't. */
	changed: RuleChange[];
	/** Rules that are new, but aren't counted. */
	uncounted: Rule[];
}

/** What rules that belong to no unit or detachment come under. The catalogue can't say that one of them isn't counted. */
const SHARED = {
	armies: "Armies",
	stratagems: "Core stratagems",
	weapons: "Weapons",
};

/**
 * Compares the rules of two versions of the catalogue, to find those that the import can't read any more. They go by
 * their names, which stay the same for longer than the ids of the export.
 */
export function compareRules(before: Catalogue, after: Catalogue): RuleChanges {
	const old = listRules(before);
	const now = listRules(after);
	const uncounted = listUncounted(after);
	const known = new Set([...old.keys(), ...listUncounted(before).keys()]);

	const lost: RuleChange[] = [];
	const changed: RuleChange[] = [];
	for (const [key, { abilities, ...rule }] of old) {
		const other = now.get(key)?.abilities;
		const change = { ...rule, before: abilities, after: other };
		if (other) {
			if (isWeaker(other, abilities)) lost.push(change);
			else if (!isSame(other, abilities)) changed.push(change);
		} else if (uncounted.has(key) || isShared(rule)) {
			lost.push(change);
		} else if (hasOwner(after, rule)) {
			changed.push(change);
		}
	}
	for (const [key, { abilities, ...rule }] of now) {
		if (!old.has(key) && hasOwner(before, rule)) {
			changed.push({ ...rule, after: abilities });
		}
	}
	return {
		lost,
		changed,
		uncounted: [...uncounted].flatMap(([key, rule]) =>
			known.has(key) ? [] : rule,
		),
	};
}

/** Whether a rule has fewer effects than before, or fewer that work without the player switching them on. */
function isWeaker(abilities: Ability[], before: Ability[]): boolean {
	const count = (abilities: Ability[]) =>
		new Set(
			abilities.flatMap(({ effects }) =>
				effects.map((effect) => JSON.stringify(effect)),
			),
		).size;
	const isAlwaysOn = ({ optional }: Ability) => !optional;
	return (
		count(abilities) < count(before) ||
		count(abilities.filter(isAlwaysOn)) < count(before.filter(isAlwaysOn))
	);
}

/** Whether a rule does the same as before, in whatever order. */
function isSame(abilities: Ability[], before: Ability[]): boolean {
	const write = (all: Ability[]) =>
		[...new Set(all.map(({ name, ...ability }) => JSON.stringify(ability)))]
			.sort()
			.join();
	return write(abilities) === write(before);
}

function isShared({ owner }: Rule): boolean {
	return Object.values(SHARED).includes(owner);
}

/** Whether a version of the catalogue has the unit or the detachment that a rule belongs to, if it belongs to one. */
function hasOwner({ units, detachments }: Catalogue, rule: Rule): boolean {
	const key = toKey(rule.owner);
	return (
		isShared(rule) ||
		[...units, ...detachments].some((each) => toKey(getOwner(each)) === key)
	);
}

/** Lists every rule that changes a fight, with all that it does. The units of an army share its rules. */
function listRules({ units, detachments, stratagems }: Catalogue) {
	const rules = new Map<string, Rule & { abilities: Ability[] }>();
	const add = (owner: string, name: string, abilities: Ability[] = []) => {
		const key = toKey(owner, name);
		const others = rules.get(key)?.abilities ?? [];
		rules.set(key, { owner, name, abilities: [...others, ...abilities] });
	};

	for (const unit of units) {
		const owner = getOwner(unit);
		for (const ability of unit.abilities) add(owner, ability.name, [ability]);
		for (const item of unit.wargear ?? []) {
			add(owner, item.name, item.abilities);
		}
		for (const rule of unit.armyRules ?? []) {
			add(SHARED.armies, rule.name, rule.abilities);
		}
		if (unit.dice) add(SHARED.armies, unit.dice);
		for (const { keywords } of unit.weapons.flatMap((each) => each.profiles)) {
			for (const keyword of keywords) {
				const known = parseKeyword(keyword);
				if (known) add(SHARED.weapons, known.name);
			}
		}
	}

	const owners = new Map(detachments.map((each) => [each.id, getOwner(each)]));
	for (const { id, abilities, enhancements } of detachments) {
		const owner = owners.get(id) ?? "";
		for (const ability of abilities) add(owner, ability.name, [ability]);
		for (const { name, abilities } of enhancements) add(owner, name, abilities);
	}
	for (const { detachment, name, versions } of stratagems) {
		add(
			owners.get(detachment ?? "") ?? SHARED.stratagems,
			name,
			versions.flatMap(({ abilities }) => abilities),
		);
	}
	return rules;
}

/** Lists the rules that the catalogue names because they aren't counted. */
function listUncounted({ units, detachments }: Catalogue): Map<string, Rule> {
	const rules = [...units, ...detachments].flatMap((each) =>
		(each.uncounted ?? []).map(({ name }) => ({ owner: getOwner(each), name })),
	);
	return new Map(rules.map((rule) => [toKey(rule.owner, rule.name), rule]));
}

/** Names a unit or a detachment together with its army, since others can have one of the same name. */
function getOwner(
	each: { name: string } & ({ faction: string } | { army: string }),
): string {
	return `${each.name} (${"faction" in each ? each.faction : each.army})`;
}

/** Wahapedia changes the capitals and the plurals of names now and then. */
function toKey(owner: string, name = ""): string {
	return `${owner.toLowerCase()}|${normaliseName(name)}`;
}
