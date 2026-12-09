import type { ReactNode } from "react";
import { describeEffect } from "@/battle/describe";
import type { ModifierGroup } from "@/battle/modifiers";
import { hasEffect } from "@/battle/unit";
import { OptionMenu } from "@/components/ui/option-menu";
import type { Effect } from "@/simulation/effects";
import { isSimulated, parseKeyword } from "@/simulation/keywords";

interface ModifierMenuProps {
	groups: ModifierGroup[];
	/** The modifiers that are switched on. */
	active: Effect[];
	onToggle: (effect: Effect) => void;
	/** Whether other weapon abilities can be typed in. */
	withAbilities?: boolean;
	/** The button that opens the menu. */
	children: ReactNode;
}

export function ModifierMenu({
	groups,
	active,
	onToggle,
	withAbilities = false,
	children,
}: ModifierMenuProps) {
	const known = groups.flatMap(({ effects }) => effects);
	const getOption = (effect: Effect) => ({
		label: describeEffect(effect),
		isSelected: hasEffect(active, effect),
		onSelect: () => onToggle(effect),
	});

	function createOption(text: string) {
		const value = text.trim().toUpperCase();
		const effect: Effect = { type: "keyword", value };
		// Abilities such as Assault don't change the result, so they aren't offered.
		return isSimulated(parseKeyword(value)) &&
			!hasEffect([...known, ...active], effect)
			? getOption(effect)
			: null;
	}

	return (
		<OptionMenu
			multiple
			placeholder={
				withAbilities
					? "Search, or type an ability such as Anti-Fly 2+"
					: "Search"
			}
			groups={[
				{
					title: "Special",
					effects: active.filter((effect) => !hasEffect(known, effect)),
				},
				...groups,
			]
				.filter(({ effects }) => effects.length > 0)
				.map(({ title, effects }) => ({
					title,
					options: effects.map(getOption),
				}))}
			createOption={withAbilities ? createOption : undefined}
		>
			{children}
		</OptionMenu>
	);
}
