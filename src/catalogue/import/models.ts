import type { AttackType } from "@/simulation/types";
import type { ModelProfile } from "../types";
import type { Row } from "./tables";
import { capitalise, normaliseName, toPlainText, toTitleCase } from "./text";

const COUNT_PATTERN = /^(\d+)(?:\s*-\s*(\d+))? (.+?)$/;

interface UnitPart {
	name: string;
	count: number;
	maxCount: number;
}

/** Combines the composition of a unit with the characteristics of its models. */
export function importModels(
	composition: Row<"Datasheets_unit_composition">[],
	profiles: Row<"Datasheets_models">[],
	keywords: Row<"Datasheets_keywords">[],
): ModelProfile[] {
	const parts = parseComposition(composition);
	const isCharacter = createCharacterCheck(keywords);

	// Some units don't say how many models they have, so those get one of each.
	const models = parts.length
		? parts
		: profiles.map(({ name = "" }) => ({ name, count: 1, maxCount: 1 }));

	return models.flatMap((part) => {
		const profile = findProfile(part.name, profiles);
		if (!profile) return [];

		const name = toTitleCase(toPlainText(part.name).replace(/ models?$/, ""));
		return {
			...part,
			name,
			...importProfile(profile),
			...(isCharacter(part.name, profile.name ?? "") && { character: true }),
		};
	});
}

function parseComposition(
	composition: Row<"Datasheets_unit_composition">[],
): UnitPart[] {
	const lines = composition.map(({ description = "" }) =>
		toPlainText(description),
	);
	// Units with a choice of compositions use the first one.
	const choice = lines.findIndex((line) => /^or:?$/i.test(line));
	const chosen = choice > 0 ? lines.slice(0, choice) : lines;

	return chosen
		.flatMap((line) => line.split(/(?:, | and )(?=\d)/))
		.flatMap((line) => {
			const match = line.replace(/[*.]+$/, "").match(COUNT_PATTERN);
			const name = match?.[3]?.replace(/ - EPIC HERO$/, "");
			if (!match || !name || /maximum/i.test(name)) return [];

			const count = Number(match[1]);
			return { name, count, maxCount: Number(match[2] ?? count) };
		});
}

/** Finds the characteristics of a model, even if its name isn't written the same way. */
function findProfile(
	name: string,
	profiles: Row<"Datasheets_models">[],
): Row<"Datasheets_models"> | undefined {
	const words = normaliseName(name).split(" ");
	const scores = profiles.map((profile) => {
		const other = normaliseName(profile.name ?? "").split(/[ ,]+/);
		const shared = words.filter((word) => other.includes(word)).length;
		return shared / Math.max(words.length, other.length);
	});
	const best = Math.max(...scores);

	// "Other models" comes last and covers every model that isn't listed by name.
	return best > 0 ? profiles[scores.indexOf(best)] : profiles.at(-1);
}

function importProfile(profile: Row<"Datasheets_models">) {
	const invulnerable = Number.parseInt(profile.inv_sv ?? "", 10);
	const note = profile.inv_sv_descr ?? "";
	const against: AttackType | undefined = /ranged attacks/i.test(note)
		? "ranged"
		: /against melee attacks/i.test(note) && !/improved/i.test(note)
			? "melee"
			: undefined;
	// Notes such as "* Against ranged attacks only" go with the asterisk of the save. Those that improve it only say to
	// what: "4+ against melee attacks".
	const invulnerableNote = capitalise(
		toPlainText(note)
			.replace(/^\*\s*/, "")
			.replace(/^.* improved to (\d\+ against \w+ attacks)\.?$/i, "$1"),
	);
	// Characteristics that a model doesn't have, such as the Move of a building, are written as "-".
	const [movement, leadership, objectiveControl] = [
		profile.M,
		profile.Ld,
		profile.OC,
	].map((value) => toPlainText(value ?? "").replace(/^-$/, ""));

	return {
		toughness: Number.parseInt(profile.T ?? "", 10),
		wounds: Number.parseInt(profile.W ?? "", 10),
		save: Number.parseInt(profile.Sv ?? "", 10) || 7,
		...(invulnerable && { invulnerable }),
		...(invulnerable && against && { invulnerableAgainst: against }),
		...(invulnerable && invulnerableNote && { invulnerableNote }),
		...(movement && { movement }),
		...(leadership && { leadership }),
		...(objectiveControl && { objectiveControl }),
	};
}

/** Characters are marked for the whole unit, or for some of its models by name. */
function createCharacterCheck(keywords: Row<"Datasheets_keywords">[]) {
	const rows = keywords.filter((row) => /^character$/i.test(row.keyword ?? ""));
	const names = rows
		.map((row) => normaliseName(row.model ?? ""))
		.filter((name) => name && name !== "all");

	return (...modelNames: string[]) =>
		names.length === 0
			? rows.length > 0
			: modelNames.map(normaliseName).some((modelName) =>
					// "Celestine" is listed as "Saint Celestine".
					names.some(
						(name) => name.includes(modelName) || modelName.includes(name),
					),
				);
}
