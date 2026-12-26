import { SITE_REPOSITORY, SITE_URL } from "@/lib/site";
import { getFightPath } from "./share";

/** Where players choose between the forms of .github/ISSUE_TEMPLATE. */
const FORMS = `${SITE_REPOSITORY}/issues/new/choose`;

/** GitHub refuses addresses that are much longer. Only fights with a great many changes come close. */
const MAX_LENGTH = 8000;

/**
 * The address where players report a bug on GitHub, which fills in the link to the fight in the form that they choose.
 * @param code The code of the link to the fight on show, if there's one.
 * @see https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue#creating-an-issue-from-a-url-query
 */
export function getReportLink(code?: string): string {
	if (!code) return FORMS;
	// The forms have a field with this name.
	const query = new URLSearchParams({ link: SITE_URL + getFightPath(code) });
	const link = `${FORMS}?${query}`;
	return link.length <= MAX_LENGTH ? link : FORMS;
}
