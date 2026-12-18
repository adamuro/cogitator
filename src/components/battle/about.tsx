import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { TEXT_LINK } from "@/components/ui/text-link";
import { cn } from "@/lib/utils";

const POINTS = [
	{
		title: "The whole attack",
		text: "Hits, wounds, saves and damage, with the abilities, stratagems and detachments of both units.",
	},
	{
		title: "More than an average",
		text: "The chance of every result, in models and in wounds, and what each weapon adds to it.",
	},
	{
		title: "The best attackers",
		text: "The units of an army, ranked by the points that it takes to destroy your target.",
	},
	{
		title: "Free, on any device",
		text: "No account needed. Once you've opened it, it also works without a connection.",
	},
];

/** What the app does, for new players and search engines, below the units on the first page. */
export function About({ className }: { className?: string }) {
	return (
		<section className={cn("space-y-6", className)}>
			<h2 className="text-xl font-semibold">Mathhammer for 11th edition</h2>
			<div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
				{POINTS.map(({ title, text }) => (
					<div key={title} className="space-y-1">
						<h3 className="font-medium">{title}</h3>
						<p className="text-sm text-pretty text-muted-foreground">{text}</p>
					</div>
				))}
			</div>
			<Link
				href="/how-it-works"
				className={cn(
					TEXT_LINK,
					"inline-flex items-center gap-1.5 text-sm text-muted-foreground",
				)}
			>
				How it works
				<ArrowRight className="size-4" />
			</Link>
		</section>
	);
}
