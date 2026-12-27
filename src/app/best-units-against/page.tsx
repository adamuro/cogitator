import type { Metadata } from "next";
import { CARD_GRID } from "@/components/targets/card-grid";
import { LinkEnd, TargetLink } from "@/components/targets/links";
import { PageFrame, PageTitle } from "@/components/text-page";
import { cn } from "@/lib/utils";
import { getArmyId, groupTargets } from "@/targets/page";
import { TARGET_PAGES } from "@/targets/read";

export const metadata: Metadata = {
	title: "Best units against every target in Warhammer 40k – Cogitator",
	description:
		"Which units of your army are the best against tanks, monsters, Terminators, characters and hordes in Warhammer 40k 11th edition, by how few points they need.",
};

/** Every target that has a page. */
export default function Targets() {
	return (
		<PageFrame className="max-w-[96rem]">
			<main className="pt-10 pb-16">
				<PageTitle>Best units against…</PageTitle>
				<p className="mt-4 max-w-3xl leading-relaxed text-pretty text-muted-foreground">
					{TARGET_PAGES.size > 0
						? "Choose a target to see which units of every army destroy it with the fewest points."
						: "The numbers are still being worked out. Please come back in an hour or two."}
				</p>
				<ul className={cn(CARD_GRID, "mt-8")}>
					{groupTargets(TARGET_PAGES).map(({ army, targets }) => (
						<li
							key={army}
							id={getArmyId(army)}
							className="scroll-mt-5 rounded-lg bg-muted p-2"
						>
							<h2 className="px-2 pt-2 pb-1.5 leading-tight font-medium">
								{army}
							</h2>
							<ul>
								{targets.map(([slug, { name, points }]) => (
									<li key={slug}>
										<TargetLink
											slug={slug}
											className="flex items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-sm leading-4.5 transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
										>
											<span className="min-w-0 wrap-break-word">{name}</span>
											<LinkEnd className="shrink-0 text-muted-foreground">
												{points} pts
											</LinkEnd>
										</TargetLink>
									</li>
								))}
							</ul>
						</li>
					))}
				</ul>
			</main>
		</PageFrame>
	);
}
