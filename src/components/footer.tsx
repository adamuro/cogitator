"use client";

import { useCatalogue } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";

/** Ends the column of the results, or the page where a unit is chosen. */
export function Footer({ className }: { className?: string }) {
	const { data: catalogue } = useCatalogue();

	return (
		<footer
			className={cn(
				"flex flex-wrap justify-between gap-x-6 gap-y-1 border-t py-5 text-muted-foreground text-xs",
				className,
			)}
		>
			<p>Unofficial, and not endorsed by Games Workshop.</p>
			{catalogue && (
				<p>
					{"Unit data from "}
					<a
						href="https://wahapedia.ru"
						target="_blank"
						rel="noreferrer"
						className="underline underline-offset-2 hover:text-foreground"
					>
						Wahapedia
					</a>
					{`, ${new Date(catalogue.updated).toLocaleDateString("en-GB", { dateStyle: "long" })}`}
				</p>
			)}
		</footer>
	);
}
