"use client";

import type { ReactNode } from "react";
import { CountInput } from "@/components/ui/count-input";
import { SortableItem } from "@/components/ui/sortable";
import { NameInput } from "@/components/ui/value-input";
import { cn } from "@/lib/utils";

const IDLE_HINT = "Can't shoot while the unit or its target is engaged";

interface ProfileRowProps {
	id: string;
	name: string;
	/** Only set if the name can be changed. */
	onRename?: (name: string) => void;
	/** The colour that stands for it in the charts. */
	color?: string;
	/** Whether it's a weapon that can't shoot, because its unit or the target is engaged. */
	isIdle?: boolean;
	count: number;
	/** The most that's allowed. */
	maxCount?: number;
	onCount: (count: number) => void;
	/** The characteristics of the profile. */
	stats: ReactNode;
	/** What the order of the rows means. */
	orderHint: string;
	/** Anything else that's worth knowing. */
	children?: ReactNode;
}

/** A model or weapon, laid out like on a datasheet. It can be dragged to change the order. */
export function ProfileRow({
	id,
	name,
	onRename,
	color,
	isIdle,
	count,
	maxCount,
	onCount,
	stats,
	orderHint,
	children,
}: ProfileRowProps) {
	return (
		<SortableItem
			id={id}
			name={name}
			hint={orderHint}
			className={cn("space-y-2 px-4 py-3", isIdle && "opacity-50")}
		>
			<div className="flex items-center justify-between gap-2">
				<h4
					title={isIdle ? IDLE_HINT : undefined}
					className="flex min-w-0 items-center gap-2 leading-tight font-medium"
				>
					{color && (
						<span
							className="size-2.5 shrink-0 rounded-full"
							style={{ backgroundColor: color }}
						/>
					)}
					{onRename ? (
						<NameInput label="Name" value={name} onChange={onRename} />
					) : (
						name
					)}
				</h4>
				<CountInput
					label={name}
					value={count}
					max={maxCount}
					onChange={onCount}
				/>
			</div>
			<div className="flex gap-1">{stats}</div>
			{children}
		</SortableItem>
	);
}
