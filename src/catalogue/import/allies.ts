import { isFor } from "../keywords";
import type { Detachment, Stratagem, Unit } from "../types";
import { NAME, NAMES, splitKeywords } from "./keywords";
import { readTargets } from "./stratagems";
import type { Row } from "./tables";
import { toPlainText } from "./text";

/** "You can include DAMNED units in your army", or "you can include the following HERETIC ASTARTES units: …". */
const INCLUDED = new RegExp(
	`\\b[Yy]ou can include (?:the following )?${NAMES} units\\b`,
	"u",
);
/** "You can include any of the following units in your army: Khorne Berzerkers (see World Eaters) …". */
const LISTED =
	/\byou can include any of the following units in your army\b[^:]*:(?<list>.*)/i;
const LISTED_UNIT = new RegExp(`(?<name>${NAME}) \\(see `, "gu");
/** "Their Faction keywords are replaced with HERETIC ASTARTES." Other allies keep those that they have. */
const REPLACED = new RegExp(
	`\\bFaction keywords are replaced with (?<gained>${NAME})`,
	"u",
);
/** "If you select this Detachment, you cannot use the Corsairs and Travelling Players army rule." */
const WITHOUT = /\byou cannot use the (?<name>[^.]+?) army rule\b/i;

/** A rule that lets an army take units of another one as allies. */
export interface AllyRule {
	/** The ids of the detachments that the army can use it with. */
	detachments: string[];
	/** The keywords or names of those units. */
	keywords: string[];
	/** The faction keyword that the rule gives them, if it does. */
	gained?: string;
}

/**
 * Reads which units of other armies each detachment can take, which its own rule can say, or a rule of its army.
 *
 * @param abilities The abilities that datasheets share, which include the rules of armies.
 * @param detachmentRules The rules of detachments.
 * @param armies The names of the armies, by their ids.
 */
export function importAllyRules(
	abilities: Row<"Abilities">[],
	detachmentRules: Row<"Detachment_abilities">[],
	detachments: Detachment[],
	armies: Map<string, string>,
): AllyRule[] {
	const without = new Map(
		detachmentRules.flatMap(({ detachment_id = "", description = "" }) => {
			const name = WITHOUT.exec(toPlainText(description))?.groups?.name;
			return name ? [[detachment_id, name]] : [];
		}),
	);
	const ofArmies = abilities.flatMap((row) => {
		const army = armies.get(row.faction_id ?? "");
		const name = toPlainText(row.name ?? "");
		const usable = detachments.filter(
			(detachment) =>
				detachment.army === army && without.get(detachment.id) !== name,
		);
		return readAllies(row, usable);
	});
	const ofDetachments = detachmentRules.flatMap((row) =>
		readAllies(
			row,
			detachments.filter(({ id }) => id === row.detachment_id),
		),
	);
	return [...ofArmies, ...ofDetachments];
}

function readAllies(
	{ description = "" }: { description?: string },
	usable: Detachment[],
) {
	const text = toPlainText(description);
	const list = LISTED.exec(text)?.groups?.list ?? "";
	const keywords = [
		...splitKeywords(INCLUDED.exec(text)?.groups?.names ?? ""),
		...[...list.matchAll(LISTED_UNIT)].flatMap(
			({ groups }) => groups?.name?.toUpperCase() ?? [],
		),
	];
	if (keywords.length === 0 || usable.length === 0) return [];

	const gained = REPLACED.exec(text)?.groups?.gained;
	const rule: AllyRule = {
		detachments: usable.map(({ id }) => id),
		keywords,
		...(gained && { gained }),
	};
	return rule;
}

/** Gives the allies of an army the faction keyword that its rule gives them, with each of its detachments. */
export function grantAllyKeywords(
	detachments: Detachment[],
	rules: AllyRule[],
): Detachment[] {
	return detachments.map((detachment) => {
		const gained = rules.flatMap((rule) =>
			rule.gained && rule.detachments.includes(detachment.id)
				? { keyword: rule.gained, keywords: rule.keywords }
				: [],
		);
		return gained.length > 0
			? { ...detachment, grants: [...gained, ...(detachment.grants ?? [])] }
			: detachment;
	});
}

/**
 * Finds out which detachments of other armies can take each unit as an ally, and which of their stratagems can then
 * target it. Wahapedia gives the copies of units on the lists of other armies the faction keyword of that army, such
 * as DRUKHARI for Corsairs, so it links stratagems to them that are only for the army's own units.
 *
 * @param rows The stratagems with their rules.
 */
export function limitAllies(
	units: Unit[],
	detachments: Detachment[],
	rules: AllyRule[],
	stratagems: Pick<Stratagem, "id" | "detachment">[],
	rows: Row<"Stratagems">[],
): Unit[] {
	const sources = new Map(stratagems.map(({ id, ...rest }) => [id, rest]));
	const targets = new Map(rows.map((row) => [row.id ?? "", readTargets(row)]));

	return units.map((unit) => {
		const { armies, allyOf = [], keywords, name } = unit;
		if (allyOf.length === 0) return unit;

		const own = [...keywords, name.toUpperCase()];
		const usable = allyOf.flatMap((army) => {
			const all = detachments.filter((detachment) => detachment.army === army);
			const named = all.filter(({ id }) =>
				rules.some(
					(rule) =>
						rule.detachments.includes(id) &&
						isFor({ keywords: rule.keywords }, own),
				),
			);
			// The army's list has the unit, so a rule that can't be read lets every detachment take it.
			return named.length > 0 ? named : all;
		});
		const canTarget = (id: string) => {
			const { detachment } = sources.get(id) ?? {};
			const source = detachments.find((other) => other.id === detachment);
			if (!source || armies.includes(source.army)) return true;
			if (!usable.includes(source)) return false;

			const gained = (source.grants ?? [])
				.filter((grant) => isFor(grant, own))
				.map(({ keyword }) => keyword);
			const names = targets.get(id) ?? [];
			return (
				names.length === 0 || isFor({ keywords: names }, [...own, ...gained])
			);
		};
		return {
			...unit,
			allyIn: usable.map(({ id }) => id),
			stratagems: unit.stratagems.filter(canTarget),
		};
	});
}
