/**
 * Whether the browser deletes what a site keeps in it once the player hasn't visited the site for 7 days. Safari does,
 * and so does every browser on iPhones and iPads, since they all run on Safari's engine. The app on the home screen
 * keeps what's saved in it. See https://webkit.org/tracking-prevention/.
 */
export function isForgetful(): boolean {
	return (
		navigator.vendor.startsWith("Apple") &&
		!matchMedia("(display-mode: standalone)").matches
	);
}
