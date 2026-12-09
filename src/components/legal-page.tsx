import { LegalLinks } from "@/components/legal-links";
import { Logo } from "@/components/logo";
import { TEXT_LINK } from "@/components/ui/text-link";
import { SITE_CONTACT } from "@/lib/site";
import Link from "next/link";
import type { ReactNode } from "react";

interface LegalPageProps {
	title: string;
	/** When the page last changed, as YYYY-MM-DD. */
	updated: string;
	children: ReactNode;
}

/**
 * A page of small print: the logo back to the app, the text in a column that's easy to read, and the other pages. Its
 * end leaves out the date of the unit data, which would load all of the units.
 */
export function LegalPage({ title, updated, children }: LegalPageProps) {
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
			<main className="mx-auto max-w-2xl text-pretty px-5 pt-10 pb-16 text-muted-foreground leading-relaxed">
				<h1 className="font-bold text-4xl text-foreground [font-stretch:115%]">
					{title}
				</h1>
				<p className="mt-2 text-sm">
					Last updated{" "}
					<time dateTime={updated}>
						{new Date(updated).toLocaleDateString("en-GB", {
							dateStyle: "long",
							timeZone: "UTC",
						})}
					</time>
				</p>
				{children}
			</main>
			<footer className="mx-auto flex max-w-2xl flex-wrap gap-x-6 gap-y-1 border-t px-5 py-5 text-muted-foreground text-xs">
				<p className="mr-auto">
					Unofficial, and not endorsed by Games Workshop.
				</p>
				<LegalLinks />
			</footer>
		</>
	);
}

export function LegalSection({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<section className="mt-10 space-y-3">
			<h2 className="font-semibold text-foreground text-xl">{title}</h2>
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
