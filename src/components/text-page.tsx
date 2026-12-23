import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { PageLinks } from "@/components/page-links";
import { TEXT_LINK } from "@/components/ui/text-link";
import { SITE_CONTACT } from "@/lib/site";

interface TextPageProps {
	title: string;
	/** When the page last changed, as YYYY-MM-DD, for those that players agree to. */
	updated?: string;
	children: ReactNode;
}

/**
 * A page of text: the logo back to the app, the text in a column that's easy to read, and the other pages. Its end
 * leaves out the date of the unit data, which would load all of the units.
 */
export function TextPage({ title, updated, children }: TextPageProps) {
	return (
		<>
			<header className="flex h-14 items-center justify-center border-b px-5">
				<Link
					href="/"
					className="flex rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				>
					<Logo />
				</Link>
			</header>
			<main className="mx-auto max-w-2xl px-5 pt-10 pb-16 leading-relaxed text-pretty text-muted-foreground">
				<h1 className="text-4xl font-bold text-foreground [font-stretch:115%]">
					{title}
				</h1>
				{updated && (
					<p className="mt-2 text-sm">
						Last updated <Day date={updated} />
					</p>
				)}
				{children}
			</main>
			<footer className="mx-auto flex max-w-2xl flex-wrap gap-x-6 gap-y-1 border-t px-5 py-5 text-xs text-muted-foreground">
				<p className="mr-auto">
					Unofficial, and not endorsed by Games Workshop.
				</p>
				<PageLinks />
			</footer>
		</>
	);
}

export function TextSection({
	title,
	children,
}: {
	title: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="mt-10 space-y-3">
			<h2 className="text-xl font-semibold text-foreground">{title}</h2>
			{children}
		</section>
	);
}

export function ContactEmail() {
	return (
		<a href={`mailto:${SITE_CONTACT}`} className={TEXT_LINK}>
			{SITE_CONTACT}
		</a>
	);
}

/** A day, given as YYYY-MM-DD, as the pages of text write it: 23 December 2026. */
export function Day({ date }: { date: string }) {
	return (
		<time dateTime={date}>
			{new Date(date).toLocaleDateString("en-GB", {
				dateStyle: "long",
				timeZone: "UTC",
			})}
		</time>
	);
}
