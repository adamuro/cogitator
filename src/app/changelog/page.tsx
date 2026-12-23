import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Day, TextPage, TextSection } from "@/components/text-page";
import { TEXT_LINK } from "@/components/ui/text-link";
import {
	type Inline,
	isForPlayers,
	parseChangelog,
	parseInline,
} from "@/lib/changelog";
import { SITE_REPOSITORY } from "@/lib/site";

export const metadata: Metadata = {
	title: "What's new – Cogitator",
	description:
		"What changed in Cogitator, the Warhammer 40k damage calculator, day by day: new rules, features and fixes.",
};

/** Read while the app is built, so that the page is saved like the others and works offline. */
const changelog = parseChangelog(
	readFileSync(join(process.cwd(), "CHANGELOG.md"), "utf8"),
);
/** The days with changes that players notice, without those for developers. */
const sections = changelog.sections
	.map((section) => ({
		...section,
		entries: section.entries.filter(isForPlayers),
	}))
	.filter(({ entries }) => entries.length > 0);

/** The changelog for players, without the links to the commits, which GitHub shows. */
export default function WhatsNew() {
	return (
		<TextPage title="What's new">
			<p className="mt-6">
				What changed in Cogitator, newest first. The units and their rules also
				update every Monday.
			</p>
			{sections.map(({ heading, date, entries }) => (
				<TextSection key={heading} title={date ? <Day date={date} /> : heading}>
					<ul className="list-disc space-y-2 pl-5 marker:text-muted-foreground/50">
						{entries.map(({ line, text }) => (
							<li key={line}>
								<Text parts={parseInline(text, changelog.references)} />
							</li>
						))}
					</ul>
				</TextSection>
			))}
			<p className="mt-10">
				Every change, with its code, is on{" "}
				<a
					href={`${SITE_REPOSITORY}/commits/main`}
					target="_blank"
					rel="noreferrer"
					className={TEXT_LINK}
				>
					GitHub
				</a>
				.
			</p>
		</TextPage>
	);
}

function Text({ parts }: { parts: Inline[] }) {
	return parts.map((part, index) => {
		const key = `${index}-${part.type}`;
		switch (part.type) {
			case "code":
				return (
					<code key={key} className="font-mono text-[0.9em] text-foreground">
						{part.text}
					</code>
				);
			case "strong":
				return (
					<strong key={key} className="font-medium text-foreground">
						{part.text}
					</strong>
				);
			case "link":
				return (
					<a key={key} href={part.href} className={TEXT_LINK}>
						{part.text}
					</a>
				);
			default:
				return part.text;
		}
	});
}
