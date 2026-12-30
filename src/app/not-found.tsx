import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/text-page";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found – Cogitator" };

/**
 * Shown at addresses that have no page. Next.js sends it along with every other page, so it only has what the app loads
 * anyway.
 */
export default function NotFound() {
	return (
		<PageFrame className="max-w-2xl">
			<main className="space-y-6 pt-[16vh] pb-[20vh] text-center text-balance">
				<h1 className="text-3xl font-bold [font-stretch:115%]">
					Lost in the warp
				</h1>
				<p className="text-muted-foreground">
					There's no page at this address. If you followed a link, part of it
					may be missing.
				</p>
				<Button asChild>
					<Link href="/">Open Cogitator</Link>
				</Button>
			</main>
		</PageFrame>
	);
}
