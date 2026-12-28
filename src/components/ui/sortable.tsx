"use client";

import {
	closestCenter,
	DndContext,
	KeyboardSensor,
	MouseSensor,
	TouchSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	arrayMove,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SortableListProps<T> {
	items: T[];
	onSort: (items: T[]) => void;
	className?: string;
	/** A SortableItem for each item that's visible. */
	children: ReactNode;
}

/** A list whose items can be dragged, also with the keyboard. */
export function SortableList<T extends { id: string }>({
	items,
	onSort,
	className,
	children,
}: SortableListProps<T>) {
	const sensors = useSensors(
		useSensor(MouseSensor),
		useSensor(TouchSensor),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);
	const getIndex = (id: unknown) => items.findIndex((item) => item.id === id);

	return (
		<DndContext
			sensors={sensors}
			collisionDetection={closestCenter}
			onDragEnd={({ active, over }) => {
				if (over) {
					onSort(arrayMove(items, getIndex(active.id), getIndex(over.id)));
				}
			}}
		>
			<SortableContext items={items} strategy={verticalListSortingStrategy}>
				<ul className={className}>{children}</ul>
			</SortableContext>
		</DndContext>
	);
}

interface SortableItemProps {
	id: string;
	name: string;
	/** What the order means, shown when the handle is hovered. */
	hint?: string;
	className?: string;
	children: ReactNode;
}

export function SortableItem({
	id,
	name,
	hint = "Drag to change the order",
	className,
	children,
}: SortableItemProps) {
	const { attributes, listeners, setNodeRef, isDragging, ...sortable } =
		useSortable({ id });
	const isAlone = sortable.items.length === 1;

	return (
		<li
			ref={setNodeRef}
			style={{
				transform: CSS.Translate.toString(sortable.transform),
				transition: sortable.transition,
			}}
			className={cn(
				"group/item relative",
				isDragging && "z-10 bg-card shadow-lg",
				className,
			)}
		>
			{!isAlone && (
				<button
					type="button"
					{...attributes}
					{...listeners}
					aria-label={`Move ${name}`}
					title={hint}
					// Fingers need more room than the icon has, which there is to the left of the item.
					className="absolute inset-y-0 left-0 z-10 flex w-4 cursor-grab touch-none items-center justify-center text-muted-foreground opacity-40 outline-none group-hover/item:opacity-100 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:-left-2 pointer-coarse:w-6 pointer-coarse:pl-2"
				>
					<GripVertical className="size-4" />
				</button>
			)}
			{children}
		</li>
	);
}
