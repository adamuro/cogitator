import type { WeaponResult } from "@/simulation/types";

/** How the charts tell a part of an attack apart: a weapon, a rule like Explosives, or one of several units. */
export interface Part {
	id: string;
	name: string;
	color: string;
}

/** A part of an attack with what it does. */
export interface PartSummary extends Part, WeaponResult {}
