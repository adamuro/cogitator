import { ArrowRight, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { encodeFight, getFightAddress, type SharedFight } from "@/battle/share";
import { FightLink, LinkEnd, TargetLink } from "@/components/targets/links";
import { TargetProfile } from "@/components/targets/target-profile";
import {
	type LinkedUnit,
	type LinkedUnits,
	UnitCards,
} from "@/components/targets/unit-cards";
import { Day, PageFrame, PageTitle } from "@/components/text-page";
import { Button } from "@/components/ui/button";
import { TEXT_LINK } from "@/components/ui/text-link";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";
import {
	describePage,
	getArmyId,
	getBestOfAll,
	getUnitsOf,
	groupTargets,
	TARGETS_PATH,
} from "@/targets/page";
import { TARGET_PAGES } from "@/targets/read";
import type { BestUnit } from "@/targets/types";

interface BestUnitsProps {
	params: Promise<{ target: string }>;
}

const BREADCRUMB =
	"rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Every page is built in advance, and there are no others. */
export const dynamicParams = false;

export function generateStaticParams() {
	return [...TARGET_PAGES.keys()].map((target) => ({ target }));
}

export async function generateMetadata({
	params,
}: BestUnitsProps): Promise<Metadata> {
	const target = TARGET_PAGES.get((await params).target);
	if (!target) return {};
	return {
		title: `Best units against ${target.phrase} in Warhammer 40k – Cogitator`,
		description: describePage(target),
	};
}

/** The units of every army that destroy a target with the fewest points. */
export default async function BestUnits({ params }: BestUnitsProps) {
	const { target: slug } = await params;
	const target = TARGET_PAGES.get(slug);
	if (!target) notFound();

	const { id, phrase, army, points, models, updated } = target;
	const others = groupTargets(TARGET_PAGES)
		.find((group) => group.army === army)
		?.targets.filter(([other]) => other !== slug);
	const armies = await Promise.all(
		target.armies.map(async (own) => ({
			...own,
			units: await linkUnits((type) => getUnitsOf(target, own.name, type)),
		})),
	);

	return (
		<PageFrame className="max-w-[96rem]">
			<main className="pt-10 pb-16">
				<nav
					aria-label="Breadcrumb"
					className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground"
				>
					<Link href={TARGETS_PATH} className={BREADCRUMB}>
						All targets
					</Link>
					<ChevronRight className="size-3.5" />
					<Link
						href={`${TARGETS_PATH}#${getArmyId(army)}`}
						className={BREADCRUMB}
					>
						{army}
					</Link>
				</nav>
				<div className="mt-3 flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
					<div className="flex-1 basis-lg">
						<PageTitle>Best units against {phrase}</PageTitle>
						<p className="mt-4 max-w-3xl leading-relaxed text-pretty text-muted-foreground">
							How many points of each unit it takes on average to destroy the
							target, with the weapons that do the most damage to it.{" "}
							<Link
								href="/how-it-works#best-attackers"
								className={cn(TEXT_LINK, "whitespace-nowrap")}
							>
								How it works
							</Link>
						</p>
						<Button asChild className="mt-6">
							<FightLink
								href={await getHref({ v: 1, u: [null, [id]], g: [null, null] })}
							>
								Try your own unit
								<LinkEnd>
									<ArrowRight />
								</LinkEnd>
							</FightLink>
						</Button>
					</div>
					<div className="rounded-lg bg-card px-4 py-3 max-sm:w-full">
						<TargetProfile points={points} models={models} />
					</div>
				</div>
				<UnitCards
					best={await linkUnits((type) => getBestOfAll(target, type))}
					armies={armies}
				/>
				{others && others.length > 0 && (
					<section className="mt-12">
						<h2 className="text-xl font-semibold">
							Other targets of the {army}
						</h2>
						<ul className="mt-3 flex flex-wrap gap-2">
							{others.map(([other, page]) => (
								<li key={other}>
									<Button asChild variant="secondary" size="sm">
										<TargetLink slug={other}>
											<LinkEnd className="justify-items-center">
												{page.name}
											</LinkEnd>
										</TargetLink>
									</Button>
								</li>
							))}
						</ul>
					</section>
				)}
				<p className="mt-12 text-sm text-muted-foreground">
					The numbers are worked out again every Monday. Those against {phrase}{" "}
					last changed on <Day date={updated} />.
				</p>
			</main>
		</PageFrame>
	);
}

/** Units for each type of attack, with just what their rows show. */
async function linkUnits(
	getUnits: (type: AttackType) => BestUnit[],
): Promise<LinkedUnits> {
	const link = (type: AttackType) => Promise.all(getUnits(type).map(linkUnit));
	return { ranged: await link("ranged"), melee: await link("melee") };
}

async function linkUnit({
	army,
	names,
	weapons,
	needed,
	fight,
}: BestUnit): Promise<LinkedUnit> {
	return { army, names, weapons, needed, href: await getHref(fight) };
}

async function getHref(fight: SharedFight): Promise<string> {
	return getFightAddress(await encodeFight(fight));
}
