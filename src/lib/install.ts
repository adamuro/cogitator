import { isForgetful } from "./forgetful";
import { isTouchScreen } from "./touch";

/** What Chrome, Edge and other browsers send once the app can be installed, which asks the player when it's told to. */
interface InstallPrompt extends Event {
	prompt(): Promise<unknown>;
}

declare global {
	interface Window {
		/** Kept by INSTALL_SCRIPT, until the player answers it. */
		installPrompt?: InstallPrompt | null;
	}
}

/**
 * Keeps the browser's question whether to install the app, for the menu of phones to ask. It can come before the app has
 * loaded, so a script in the page waits for it. Browsers then don't show a bar of their own, which they still do on wide
 * screens, since those don't have the menu.
 */
export const INSTALL_SCRIPT = `addEventListener("beforeinstallprompt",e=>{if(matchMedia("(min-width:48rem)").matches)return;e.preventDefault();window.installPrompt=e});addEventListener("appinstalled",()=>{window.installPrompt=null});`;

/** Calls a function whenever canAskToInstall() may have changed. */
export function subscribeToInstalling(onChange: () => void) {
	window.addEventListener("beforeinstallprompt", onChange);
	window.addEventListener("appinstalled", onChange);
	return () => {
		window.removeEventListener("beforeinstallprompt", onChange);
		window.removeEventListener("appinstalled", onChange);
	};
}

/** Whether the browser can ask the player to install the app. */
export function canAskToInstall(): boolean {
	return Boolean(window.installPrompt);
}

/** Asks the player to install the app, which browsers only do right after a press. */
export async function askToInstall() {
	const { installPrompt } = window;
	// Each question can only be asked once. After a no, the browser sends another one, maybe before this gets here.
	await installPrompt?.prompt().catch(() => {});
	if (window.installPrompt === installPrompt) window.installPrompt = null;
}

/** Whether players install the app from the menu of their browser, as on iPhones and iPads, where pages can't ask. */
export function isInstalledByHand(): boolean {
	// Every browser there is forgetful, but the app on the home screen isn't. Macs don't have a touch screen.
	return isForgetful() && isTouchScreen();
}
