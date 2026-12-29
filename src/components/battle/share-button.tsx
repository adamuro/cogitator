"use client";

import { Check, Share2 } from "lucide-react";
import { getFightName } from "@/battle/saved";
import { getFightPath, shareFight } from "@/battle/share";
import type { Battle } from "@/battle/types";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import { useShare } from "@/hooks/share";

interface ShareButtonProps {
	battle: Battle;
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
	className?: string;
	/** For a label that only screen readers read where there's little room. */
	labelClassName?: string;
}

/** Shares a link to the fight. */
export function ShareButton({
	battle,
	datasheets,
	stratagems,
	detachments,
	className,
	labelClassName,
}: ShareButtonProps) {
	const { isCopied, share } = useShare();

	return (
		// The rules come from the catalogue, so the link can only be made once it has loaded.
		<Button
			variant="ghost"
			size="sm"
			disabled={datasheets.size === 0}
			onClick={() =>
				share({
					title: getFightName(battle),
					what: "this fight",
					path: shareFight(battle, datasheets, stratagems, detachments).then(
						getFightPath,
					),
				})
			}
			className={className}
		>
			{isCopied ? <Check /> : <Share2 />}
			<span aria-live="polite" className={labelClassName}>
				{isCopied ? "Link copied" : "Share"}
			</span>
		</Button>
	);
}
