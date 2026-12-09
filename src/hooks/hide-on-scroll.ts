import { type RefObject, useEffect } from "react";

/** How far the page scrolls one way before the element hides or comes back, so that a shaky finger can't flicker it. */
const TOLERANCE = 8;

/**
 * Marks the element with data-hidden while the player scrolls down the page, and unmarks it once they scroll back up or
 * come near the top. It's never hidden while one of its menus is open or the keyboard is on it, and moving the keyboard
 * onto it brings it back.
 */
export function useHideOnScrollDown(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		/** Where the page was when the element last hid or came back. */
		let last = window.scrollY;
		/** Where the page was at the last scroll event. */
		let current = last;

		const show = () => {
			delete element.dataset.hidden;
		};
		const hide = () => {
			if (element.querySelector(":focus-visible, [aria-expanded='true']")) {
				return;
			}
			element.dataset.hidden = "";
		};

		const onScroll = () => {
			const y = window.scrollY;
			current = y;
			// Phones bounce past both ends of the page, which isn't the player scrolling.
			const end = document.documentElement.scrollHeight - window.innerHeight;
			if (y < 0 || y > end) return;
			if (y <= element.offsetHeight) show();
			else if (Math.abs(y - last) < TOLERANCE) return;
			else if (y > last) hide();
			else show();
			last = y;
		};
		// The keyboard brings it back at once, for browsers that would then scroll the page to a button off the screen.
		// Others already did, before they said where the focus went, so the page goes back to where it was.
		const onFocus = ({ target }: FocusEvent) => {
			const isKeyboard =
				target instanceof Element && target.matches(":focus-visible");
			if (!isKeyboard || !element.hasAttribute("data-hidden")) return;
			element.style.transition = "none";
			show();
			element.getBoundingClientRect();
			element.style.transition = "";
			if (window.scrollY !== current) {
				window.scrollTo({ top: current, behavior: "instant" });
			}
		};

		window.addEventListener("scroll", onScroll, { passive: true });
		element.addEventListener("focusin", onFocus);
		return () => {
			window.removeEventListener("scroll", onScroll);
			element.removeEventListener("focusin", onFocus);
		};
	}, [ref]);
}
