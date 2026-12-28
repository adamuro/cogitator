const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

/**
 * Writes a day, given as YYYY-MM-DD, like 23 December 2026. Browsers can write it too, but the first date that one
 * writes takes it so long on phones that the first page would freeze for a moment.
 */
export function formatDay(day: string): string {
	const [year, month, date] = day.split("-");
	return `${Number(date)} ${MONTHS[Number(month) - 1]} ${year}`;
}
