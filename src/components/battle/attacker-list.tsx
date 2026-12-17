"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
	type ChangedAttacks,
	describeAttacker,
	getAttackerKeys,
	getAttackerNames,
} from "@/battle/attackers";
import { type ColorSlots, getColor } from "@/battle/colors";
import type { Battle } from "@/battle/types";
import { Button } from "@/components/ui/button";
import { SortableItem, SortableList } from "@/components/ui/sortable";
import { cn } from "@/lib/utils";

interface AttackerListProps {
	/** The fight of each unit, in the order in which they attack. */
	attacks: Battle[];
	/** The colour of each unit in the charts, by its key. */
	colors: ColorSlots;
	/** The place of the one whose settings are on show. */
	chosen: number;
	onChoose: (index: number) => void;
	/** Gets the units in their new order, with the place of the one that's on show then. */
	onChange: (changed: ChangedAttacks) => void;
	/** Gets the units that are left once one is removed, with the place of the one that's on show then. */
	onRemove: (changed: ChangedAttacks, name: string) => void;
	/** What comes after the units, such as a button that adds another one. */
	children?: ReactNode;
}

/** The units that attack one after the other. Choosing one shows its settings. */
export function AttackerList({
	attacks,
	colors,
	chosen,
	onChoose,
	onChange,
	onRemove,
	children,
}: AttackerListProps) {
	const keys = getAttackerKeys(attacks);
	const names = getAttackerNames(attacks, false);
	const items = attacks.map((attack, index) => ({
		id: keys[index] ?? "",
		attack,
	}));
	const list = useRef<HTMLDivElement>(null);
	/** The rows, of which one gets the focus when the button that had it is gone. */
	const rows = useRef<(HTMLButtonElement | null)[]>([]);
	const [focusing, setFocusing] = useState<number>();

	useEffect(() => {
		if (focusing === undefined) return;
		rows.current[focusing]?.focus();
		setFocusing(undefined);
	}, [focusing]);

	// The list goes away with all but one of the units. What comes after it, which is that unit, then gets the focus.
	useEffect(() => {
		const next = list.current?.nextElementSibling;
		return () => {
			if (document.activeElement !== document.body) return;
			next?.querySelector("button")?.focus({ preventScroll: true });
		};
	}, []);

	function remove(index: number) {
		const left = attacks.filter((_, other) => other !== index);
		const last = left.length - 1;
		onRemove(
			{
				attacks: left,
				index: Math.min(index < chosen ? chosen - 1 : chosen, last),
			},
			names[index] ?? "",
		);
		setFocusing(Math.min(index, last));
	}

	return (
		<div ref={list} className="rounded-xl bg-card p-1">
			<SortableList
				items={items}
				onSort={(sorted) =>
					onChange({
						attacks: sorted.map(({ attack }) => attack),
						index: sorted.findIndex(({ id }) => id === keys[chosen]),
					})
				}
				className="space-y-1"
			>
				{items.map(({ id, attack }, index) => {
					const name = names[index] ?? "";
					const isChosen = index === chosen;
					return (
						<SortableItem
							key={id}
							id={id}
							name={name}
							hint="Drag to change who attacks first"
							className={cn(
								"flex items-center rounded-lg pr-1 transition-colors",
								isChosen
									? "bg-selected text-selected-foreground"
									: "hover:bg-accent",
							)}
						>
							{/* The button reaches over the whole row, below the ones next to it. */}
							<button
								ref={(button) => {
									rows.current[index] = button;
								}}
								type="button"
								aria-current={isChosen || undefined}
								onClick={() => onChoose(index)}
								className="flex min-w-0 flex-1 gap-2 py-2 pr-1 pl-5 text-left leading-tight outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
							>
								<span
									className="mt-1 size-2.5 shrink-0 rounded-full"
									style={{ backgroundColor: getColor(colors, id) }}
								/>
								<span className="min-w-0">
									<span className="line-clamp-2 font-medium wrap-break-word">
										{name}
									</span>
									<span className="block text-sm text-muted-foreground">
										{describeAttacker(attack)}
									</span>
								</span>
							</button>
							<Button
								variant="ghost"
								size="icon-sm"
								aria-label={`Remove ${name}`}
								title={`Remove ${name}`}
								onClick={() => remove(index)}
								className="relative z-10 text-muted-foreground hover:bg-foreground/10 focus-visible:bg-foreground/10"
							>
								<X />
							</Button>
						</SortableItem>
					);
				})}
			</SortableList>
			{children}
		</div>
	);
}
