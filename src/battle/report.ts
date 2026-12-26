import { SITE_REPOSITORY, SITE_URL } from "@/lib/site";
import { getFightPath } from "./share";

/** Where issues start on GitHub, with one of the forms of .github/ISSUE_TEMPLATE. */
const NEW_ISSUE = `${SITE_REPOSITORY}/issues/new`;
const BUG_FORM = "2-bug.yml";

/** GitHub refuses addresses that are much longer. Only fights with a great many changes come close. */
const MAX_LENGTH = 8000;

/** How much of an error goes into a report. Its message can be long, and code can call itself thousands of times. */
const MAX_TITLE = 100;
const MAX_MESSAGE = 500;
const MAX_CALLS = 5;

/**
 * The address where players report a bug on GitHub, which fills in the link to the fight in the form that they choose.
 * @param code The code of the link to the fight on show, if there's one.
 * @see https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue#creating-an-issue-from-a-url-query
 */
export function getReportLink(code?: string): string {
	return fillIn(`${NEW_ISSUE}/choose`, {}, code);
}

/**
 * The address where players report that the app failed, which opens the form for bugs with what went wrong and the link
 * to the fight.
 * @param code The code of the link to the fight that the app failed with, if there's one.
 */
export function getFailureLink(error: unknown, code?: string): string {
	const message = String(error).slice(0, MAX_MESSAGE);
	const fields = {
		template: BUG_FORM,
		title: `Crash: ${message}`.slice(0, MAX_TITLE),
		// As code, or GitHub would take the "@" in what Safari and Firefox write for the name of a user.
		what: ["```", message, ...getCalls(error), "```"].join("\n"),
	};
	return fillIn(NEW_ISSUE, fields, code);
}

/** Where in the code an error happened, the innermost call first, as browsers write it: with a line and a column. */
function getCalls(error: unknown): string[] {
	const { stack = "" } = error instanceof Error ? error : {};
	return stack
		.split("\n")
		.filter((line) => /:\d+:\d+\)?$/.test(line))
		.slice(0, MAX_CALLS);
}

/** Fills in the fields of the forms by their names, and the link to the fight if there's room for it. */
function fillIn(
	address: string,
	fields: Record<string, string>,
	code?: string,
): string {
	const fill = (filled: Record<string, string>) => {
		const query = new URLSearchParams(filled).toString();
		return query ? `${address}?${query}` : address;
	};
	if (code) {
		const link = fill({ ...fields, link: SITE_URL + getFightPath(code) });
		if (link.length <= MAX_LENGTH) return link;
	}
	return fill(fields);
}
