"use client";

import { PageLinks } from "@/components/page-links";
import { TEXT_LINK } from "@/components/ui/text-link";
import { useCatalogue } from "@/hooks/catalogue";
import { formatDay } from "@/lib/day";
import { cn } from "@/lib/utils";

/** Ends the column of the results, or the page where a unit is chosen. */
export function Footer({ className }: { className?: string }) {
	const { data: catalogue } = useCatalogue();

	return (
		<footer
			className={cn(
				"flex flex-wrap gap-x-6 border-t py-4 text-xs/6 text-muted-foreground",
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
						className={cn(TEXT_LINK, "inline-block")}
					>
						Wahapedia
					</a>
					{`, ${formatDay(catalogue.updated)}`}
				</p>
			)}
			<PageLinks />
		</footer>
	);
}
