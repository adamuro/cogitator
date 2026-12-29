"use client";

import {
	createContext,
	useContext,
	useEffect,
	useEffectEvent,
	useState,
} from "react";
import { OpenSteps, type PageSteps } from "@/lib/open-steps";
import { useHasBeen } from "./has-been";

/** How long it takes windows to open and close, in milliseconds, with some time to spare. */
const ANIMATION = 500;

let openSteps: OpenSteps | undefined;

/** What's open on this page of the browser, from the first time that something needs it. */
function getOpenSteps(): OpenSteps {
	if (!openSteps) {
		window.addEventListener("popstate", skipAnimations);
		openSteps = new OpenSteps(window);
	}
	return openSteps;
}

/** Has windows open and close at once after a swipe, which has shown the player the page without them already. */
function skipAnimations({ hasUAVisualTransition }: PopStateEvent) {
	if (!hasUAVisualTransition) return;
	const { dataset } = document.documentElement;
	dataset.swiped = "";
	setTimeout(() => delete dataset.swiped, ANIMATION);
}

/**
 * How many windows a component is in, which is 0 on the page itself, or null if one of them is closed. What's in one that
 * closes is there a moment longer.
 */
export const WindowContext = createContext<number | null>(0);

/**
 * Whether what's in a window is needed, which it is from the first time that the window opens. Until then, the page has
 * less to do, above all as it opens itself. It then stays, so that the window can close smoothly.
 */
export function useIsNeeded(): boolean {
	return useHasBeen(useContext(WindowContext) !== null);
}

/**
 * Has going back, such as with a swipe on phones, take back what the player opened, rather than leave the app.
 * @param steps Whether something is open, or how many steps the player took in it.
 * @param onBack Takes back the last step.
 */
export function useBack(steps: boolean | number, onBack: () => void) {
	const depth = useContext(WindowContext);
	const count = Number(steps);
	const goBack = useEffectEvent(onBack);

	useEffect(() => {
		if (depth === null) return;
		const closed = Array.from({ length: count }, () =>
			getOpenSteps().add(() => goBack(), depth),
		);
		return () => {
			for (const close of closed) close();
		};
	}, [count, depth]);
}

interface WindowProps {
	open?: boolean;
	defaultOpen?: boolean;
	onOpenChange?: (isOpen: boolean) => void;
	/** Whether it's one of the steps of the page, which going back closes already. */
	isPageStep?: boolean;
}

/**
 * Has going back close a window or a menu.
 * @returns What its root needs for that, and how deep in windows it puts what's in it.
 */
export function useWindow({
	open,
	defaultOpen = false,
	onOpenChange,
	isPageStep = false,
}: WindowProps) {
	const around = useContext(WindowContext);
	const [isOpenHere, setOpenHere] = useState(defaultOpen);
	const isOpen = open ?? isOpenHere;
	const changeOpen = (changed: boolean) => {
		setOpenHere(changed);
		onOpenChange?.(changed);
	};
	useBack(isOpen && !isPageStep, () => changeOpen(false));
	return {
		root: { open: isOpen, onOpenChange: changeOpen },
		depth: around !== null && isOpen ? around + 1 : null,
	};
}

/**
 * Has going back and forward show the steps of a page.
 * @param place The place of the step on show, which is 0 for the first one.
 */
export function usePageBack(place: number, { goTo, restart }: PageSteps) {
	const show = useEffectEvent(goTo);
	const startOver = useEffectEvent(restart);
	const getPlace = useEffectEvent(() => place);

	useEffect(
		() =>
			getOpenSteps().follow(
				{ goTo: (place) => show(place), restart: () => startOver() },
				getPlace(),
			),
		[],
	);
	useEffect(() => getOpenSteps().movePage(place), [place]);
}
