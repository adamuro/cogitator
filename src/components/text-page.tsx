import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { PageLinks } from "@/components/page-links";
import { ThemeSwitch } from "@/components/theme-switch";
import { TEXT_LINK } from "@/components/ui/text-link";
import { SITE_CONTACT } from "@/lib/site";
import { cn } from "@/lib/utils";

interface TextPageProps {
	title: string;
	/** When the page last changed, as YYYY-MM-DD, for those that players agree to. */
	updated?: string;
	children: ReactNode;
}

/** A page of text, in a column that's easy to read. */
export function TextPage({ title, updated, children }: TextPageProps) {
	return (
		<PageFrame className="max-w-2xl">
			<main className="pt-10 pb-16 leading-relaxed text-pretty text-muted-foreground">
				<PageTitle>{title}</PageTitle>
				{updated && (
					<p className="mt-2 text-sm">
						Last updated <Day date={updated} />
					</p>
				)}
				{children}
			</main>
		</PageFrame>
	);
}

/**
 * What every page next to the app has: the logo back to the app with the switch between light and dark, and the other
 * pages at the end, which leaves out the date of the unit data, since that would load all of the units.
 */
export function PageFrame({
	className,
	children,
}: {
	/** Says how wide the page and its end are. */
	className: string;
	children: ReactNode;
}) {
	return (
		<>
			<header className="grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b px-2 md:px-5">
				<Link
					href="/"
					className="col-start-2 flex rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
				>
					<Logo />
				</Link>
				{/* Where the account is in the app. */}
				<ThemeSwitch className="col-start-3 justify-self-end max-md:mr-2" />
			</header>
			<div className={cn("mx-auto px-5", className)}>{children}</div>
			<footer
				className={cn(
					"mx-auto flex flex-wrap gap-x-6 gap-y-1 border-t px-5 py-5 text-xs text-muted-foreground",
					className,
				)}
			>
				<p className="mr-auto">
					Unofficial, and not endorsed by Games Workshop.
				</p>
				<PageLinks />
			</footer>
		</>
	);
}

export function PageTitle({ children }: { children: ReactNode }) {
	return (
		<h1 className="text-4xl font-bold text-balance text-foreground [font-stretch:115%]">
			{children}
		</h1>
	);
}

export function TextSection({
	id,
	title,
	children,
}: {
	/** Set if other pages link to it. */
	id?: string;
	title: ReactNode;
	children: ReactNode;
}) {
	return (
		<section id={id} className="mt-10 scroll-mt-5 space-y-3">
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
