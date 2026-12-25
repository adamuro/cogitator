"use client";

import { Check, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getFightName } from "@/battle/saved";
import { getFightPath, shareFight } from "@/battle/share";
import type { Battle } from "@/battle/types";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { isTouchScreen } from "@/lib/touch";

interface ShareButtonProps {
	battle: Battle;
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
	className?: string;
	/** For a label that only screen readers read where there's little room. */
	labelClassName?: string;
}

/** Copies a link to the fight, or opens the share sheet on phones, which reaches the apps players chat in. */
export function ShareButton({
	battle,
	datasheets,
	stratagems,
	detachments,
	className,
	labelClassName,
}: ShareButtonProps) {
	const [isCopied, setCopied] = useState(false);

	useEffect(() => {
		if (!isCopied) return;
		const timeout = setTimeout(() => setCopied(false), 2000);
		return () => clearTimeout(timeout);
	}, [isCopied]);

	async function share() {
		const link = getLink();
		if (navigator.share && isTouchScreen()) {
			const shared = { title: getFightName(battle), url: await link };
			// Closing the share sheet without sharing counts as an error.
			await navigator.share(shared).catch(() => {});
			return;
		}
		try {
			await copyText(link);
			setCopied(true);
		} catch {
			// Some browsers don't let pages copy, so the player copies the link.
			window.prompt("Copy the link to this fight:", await link);
		}
	}

	async function getLink() {
		const code = await shareFight(battle, datasheets, stratagems, detachments);
		return window.location.origin + getFightPath(code);
	}

	return (
		// The rules come from the catalogue, so the link can only be made once it has loaded.
		<Button
			variant="ghost"
			size="sm"
			disabled={datasheets.size === 0}
			onClick={share}
			className={className}
		>
			{isCopied ? <Check /> : <Share2 />}
			<span aria-live="polite" className={labelClassName}>
				{isCopied ? "Link copied" : "Share"}
			</span>
		</Button>
	);
}
