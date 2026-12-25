"use client";

import { Check } from "lucide-react";
import { type ReactNode, useState } from "react";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "./command";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export interface Option {
	label: string;
	/** Tells the option apart from others with the same label. Searching still finds it by its label. */
	value?: string;
	/** What else there is to know about it, in fewer words than the label, such as a count. */
	detail?: string;
	isSelected?: boolean;
	onSelect: () => void;
}

interface OptionMenuProps {
	/** The button that opens the menu. */
	children: ReactNode;
	placeholder: string;
	/** The side of the button that the menu lines up with. */
	align?: "start" | "end";
	groups: { title?: string; options: Option[] }[];
	/** Turns the typed text into another option, if possible. */
	createOption?: (text: string) => Option | null;
	/** Keeps the menu open, so that the player can choose several options. */
	multiple?: boolean;
}

/** A searchable list of options that can be switched on and off. */
export function OptionMenu({
	children,
	placeholder,
	align = "start",
	groups,
	createOption,
	multiple = false,
}: OptionMenuProps) {
	const [isOpen, setIsOpen] = useState(false);
	const [search, setSearch] = useState("");
	const created = createOption?.(search);

	function changeOpen(open: boolean) {
		setIsOpen(open);
		setSearch("");
	}

	const renderOption = ({ onSelect, ...option }: Option) => (
		<OptionItem
			key={option.value ?? option.label}
			{...option}
			multiple={multiple}
			onSelect={() => {
				onSelect();
				if (!multiple) changeOpen(false);
			}}
		/>
	);

	return (
		<Popover open={isOpen} onOpenChange={changeOpen}>
			<PopoverTrigger asChild>{children}</PopoverTrigger>
			<PopoverContent
				align={align}
				collisionPadding={16}
				onOpenAutoFocus={(event) => {
					if (isTouchScreen()) event.preventDefault();
				}}
				className={cn(
					"flex max-h-(--radix-popover-content-available-height) max-w-[calc(100vw-2rem)] flex-col p-0",
					multiple &&
						"w-136 [&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:flex-wrap [&_[cmdk-group-items]]:gap-1.5 [&_[cmdk-group-items]]:px-2 [&_[cmdk-group-items]]:pb-2",
				)}
			>
				<Command>
					<CommandInput
						placeholder={placeholder}
						value={search}
						onValueChange={setSearch}
						className="text-base"
					/>
					<CommandList className="max-h-104">
						<CommandEmpty>Nothing found.</CommandEmpty>
						{groups.map(({ title, options }, index) => (
							<CommandGroup key={title ?? index} heading={title}>
								{options.map(renderOption)}
							</CommandGroup>
						))}
						{created && <CommandGroup>{renderOption(created)}</CommandGroup>}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

function OptionItem({
	label,
	value,
	detail,
	isSelected,
	onSelect,
	multiple,
}: Option & { multiple: boolean }) {
	return (
		<CommandItem
			value={value ?? label}
			keywords={value === undefined ? undefined : [label]}
			onSelect={onSelect}
			className={cn(
				multiple && "bg-accent px-2.5 marked:ring-2 marked:ring-ring",
				multiple && isSelected && "bg-selected! text-selected-foreground!",
			)}
		>
			{label}
			{detail && (
				<span className="ml-auto shrink-0 text-muted-foreground">{detail}</span>
			)}
			{isSelected && !multiple && (
				<Check className={cn(!detail && "ml-auto")} />
			)}
			{isSelected && <span className="sr-only">(selected)</span>}
		</CommandItem>
	);
}
