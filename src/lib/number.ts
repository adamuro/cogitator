/**
 * Writes a number like 1,234.5, with as many digits after the point as it's told. Browsers can write it too, but the
 * first number that one writes takes it so long on phones that the first result would show later.
 */
export function formatFixed(value: number, digits = 0): string {
	// Halves are rounded up, also those that computers keep as a little less, such as 9.95.
	const fixed = (value * (1 + Number.EPSILON)).toFixed(digits);
	const [whole = "", rest] = fixed.split(".");
	const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
	return rest ? `${grouped}.${rest}` : grouped;
}
