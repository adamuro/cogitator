/**
 * Copies a text that may still have to be made. Safari only lets a page copy while it handles the press of a button, so
 * the text is promised there and then, and follows once it's made. Throws if the browser doesn't let the page copy.
 */
export async function copyText(text: Promise<string>): Promise<void> {
	if (typeof ClipboardItem === "undefined") {
		await navigator.clipboard.writeText(await text);
		return;
	}
	const type = "text/plain";
	const blob = text.then((made) => new Blob([made], { type }));
	await navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
}
