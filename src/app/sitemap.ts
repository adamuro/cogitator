import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { getTargetPath, TARGETS_PATH } from "@/targets/page";
import { TARGET_PAGES } from "@/targets/read";

/** The pages that search engines should know, with the day on which those of the targets last changed. */
export default function sitemap(): MetadataRoute.Sitemap {
	const pages = [
		"/",
		"/how-it-works",
		TARGETS_PATH,
		"/changelog",
		"/terms",
		"/privacy",
	];
	return [
		...pages.map((path) => ({ url: `${SITE_URL}${path}` })),
		...[...TARGET_PAGES].map(([slug, { updated }]) => ({
			url: `${SITE_URL}${getTargetPath(slug)}`,
			lastModified: updated,
		})),
	];
}
