import {
	copyAttack,
	createAttack,
	listCopyable,
	MAX_ATTACKERS,
} from "@/battle/attackers";
import { getPoints } from "@/battle/points";
import type { RecentUnit } from "@/battle/recent";
import type { SavedFight } from "@/battle/saved";
import { organiseAsList } from "@/battle/sides";
import type { Battle } from "@/battle/types";
import { AddButton } from "@/components/ui/add-button";
import { UnitPicker } from "./unit-picker";

interface AddAttackerProps {
	/** Those that are there already. */
	attacks: Battle[];
	/** The one whose settings are on show, whose army the new one is in. */
	beside: Battle;
	/** The attackers that the player used last. */
	recent: RecentUnit[];
	onAdd: (attack: Battle) => void;
	/** Called with the attacker that the player saved earlier and chose now. */
	onOpenSaved: (saved: SavedFight) => void;
	className?: string;
}

/**
 * Adds a unit that attacks the same target, until there are as many as there can be. It can also be one that's there
 * already, as when a unit shoots first and then fights.
 */
export function AddAttacker({
	attacks,
	beside,
	recent,
	onAdd,
	onOpenSaved,
	className,
}: AddAttackerProps) {
	if (attacks.length >= MAX_ATTACKERS) return null;

	return (
		<UnitPicker
			title="Add an attacker"
			side="attacker"
			army={beside.attacker?.army}
			recent={recent}
			inFight={listCopyable(attacks).map(({ name, attack }) => ({
				name,
				points: attack.attacker && getPoints(attack.attacker),
				onSelect: () => onAdd(copyAttack(attack)),
			}))}
			onSelect={(unit, detachments) => {
				const attack = createAttack(unit, beside);
				// A unit from a list comes with the detachments of the list, and a recent one with those that it had.
				onAdd(
					detachments
						? organiseAsList(attack, "attacker", detachments)
						: attack,
				);
			}}
			onOpenSaved={onOpenSaved}
		>
			<AddButton className={className}>Add an attacker</AddButton>
		</UnitPicker>
	);
}
