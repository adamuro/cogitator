import { simulate } from "../simulate";
import type {
	AttackingWeapon,
	Situation,
	Target,
	TargetGroup,
	WeaponProfile,
} from "../types";

export const SITUATION: Situation = {
	halfRange: false,
	steady: false,
	stationary: false,
	charged: false,
	cover: false,
	plungingFire: false,
	attackerEngaged: false,
	engagedElsewhere: false,
	targetEngaged: false,
	snapShooting: false,
	indirect: false,
	spotted: false,
};

type WeaponOptions = Partial<WeaponProfile> &
	Partial<
		Pick<AttackingWeapon, "id" | "type" | "count" | "effects" | "mortalWounds">
	>;

/** A weapon that hits on 3+ with Strength 4, AP0 and 1 damage, unless told otherwise. */
export function createWeapon(options: WeaponOptions = {}): AttackingWeapon {
	const { id, type, count, effects, mortalWounds, ...profile } = options;
	return {
		id: id ?? "weapon",
		type: type ?? "ranged",
		count: count ?? 1,
		effects: effects ?? [],
		profile: {
			attacks: "6",
			skill: 3,
			strength: 4,
			ap: 0,
			damage: "1",
			keywords: [],
			...profile,
		},
		...(mortalWounds && { mortalWounds }),
	};
}

/** Twenty models with Toughness 4, 1 wound and no save, unless told otherwise. */
export function createGroup(options: Partial<TargetGroup> = {}): TargetGroup {
	return {
		id: "group",
		models: 20,
		toughness: 4,
		wounds: 1,
		save: 7,
		character: false,
		attached: false,
		effects: [],
		...options,
	};
}

export function createTarget(
	groups: Partial<TargetGroup>[] = [{}],
	options: Partial<Target> = {},
): Target {
	return {
		groups: groups.map(createGroup),
		keywords: ["INFANTRY"],
		effects: [],
		...options,
	};
}

/** @param runs How often it's played out, if chances have to be more exact than usual. */
export function fight(
	weapons: WeaponOptions | WeaponOptions[],
	target: Target = createTarget(),
	situation: Partial<Situation> = {},
	runs?: number,
) {
	const result = simulate(
		{
			attack: {
				weapons: [weapons].flat().map(createWeapon),
				situation: { ...SITUATION, ...situation },
			},
			target,
		},
		runs,
	);
	const weapon = result.weapons[0];
	if (!weapon) throw new Error("The fight needs a weapon.");

	return { ...result, weapon };
}
