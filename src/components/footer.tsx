"use client";

import { LegalLinks } from "@/components/legal-links";
import { TEXT_LINK } from "@/components/ui/text-link";
import { useCatalogue } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";

/** Ends the column of the results, or the page where a unit is chosen. */
export function Footer({ className }: { className?: string }) {
	const { data: catalogue } = useCatalogue();

	return (
		<footer
			className={cn(
				"flex flex-wrap gap-x-6 gap-y-1 border-t py-5 text-muted-foreground text-xs",
				className,
			)}
		>
			<p className="mr-auto">Unofficial, and not endorsed by Games Workshop.</p>
			{catalogue && (
				<p>
					{"Unit data from "}
					<a
						href="https://wahapedia.ru"
						target="_blank"
						rel="noreferrer"
						className={TEXT_LINK}
					>
						Wahapedia
					</a>
					{`, ${new Date(catalogue.updated).toLocaleDateString("en-GB", { dateStyle: "long" })}`}
				</p>
			)}
			<LegalLinks />
		</footer>
	);
}
