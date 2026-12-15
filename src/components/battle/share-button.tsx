"use client";

import { Check, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { shareFight } from "@/battle/share";
import type { Battle } from "@/battle/types";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import { isTouchScreen } from "@/lib/touch";

interface ShareButtonProps {
	battle: Battle;
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
	className?: string;
}

/** Copies a link to the fight, or opens the share sheet on phones, which reaches the apps players chat in. */
export function ShareButton({
	battle,
	datasheets,
	stratagems,
	detachments,
	className,
}: ShareButtonProps) {
	const [isCopied, setCopied] = useState(false);

	useEffect(() => {
		if (!isCopied) return;
		const timeout = setTimeout(() => setCopied(false), 2000);
		return () => clearTimeout(timeout);
	}, [isCopied]);

	async function share() {
		const code = await shareFight(battle, datasheets, stratagems, detachments);
		const url = `${window.location.origin}/fight/${code}`;
		if (navigator.share && isTouchScreen()) {
			const { attacker, defender } = battle;
			const title = `${attacker?.parts[0]?.name} vs ${defender?.parts[0]?.name}`;
			// Closing the share sheet without sharing counts as an error.
			await navigator.share({ title, url }).catch(() => {});
			return;
		}
		try {
			await navigator.clipboard.writeText(url);
			setCopied(true);
		} catch {
			// Some browsers don't let pages copy, so the player copies the link.
			window.prompt("Copy the link to this fight:", url);
		}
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
			<span aria-live="polite">{isCopied ? "Link copied" : "Share"}</span>
		</Button>
	);
}
