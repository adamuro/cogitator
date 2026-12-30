import type { Page } from "@playwright/test";

/**
 * Finds what looks wrong on any page, without knowing what's on it: text that's cut off, sticks out of its button or
 * covers other text, buttons that can't be pressed, aren't level with the one next to them or are too close to it for a
 * finger, fields that iPhones zoom in on, windows that touch the edge of the screen, and anything that scrolls though it
 * shouldn't. Returns a sentence for each problem.
 */
export async function findProblems(page: Page): Promise<string[]> {
	const size = page.viewportSize();
	if (!size) throw new Error("The page has no size.");
	return page.evaluate(inspect, size);
}

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

/** What's around an element, as far as it cuts off what's in it. */
interface Frame {
	/** The part that's on show now, inside of every box that cuts off or scrolls. */
	shown: Box;
	/** The part that can be on show at all, since the player can't scroll the rest into view. */
	reachable: Box;
	/** The part before a name ends with three dots, which is meant to be cut off. */
	short: Box;
}

/** Runs in the browser, so it can't use anything from outside of it. */
function inspect({ width, height }: { width: number; height: number }) {
	const problems = new Set<string>();
	const root = document.documentElement;
	const elements = [...document.body.querySelectorAll<HTMLElement>("*")];

	const quote = (text: string | null | undefined) => {
		const words = (text ?? "").replace(/\s+/g, " ").trim();
		return `"${words.length > 40 ? `${words.slice(0, 40)}…` : words}"`;
	};
	const name = (element: Element) => {
		const title = document.getElementById(
			element.getAttribute("aria-labelledby") ?? "",
		);
		return quote(
			element.getAttribute("aria-label") ||
				(title ?? element).textContent ||
				element.tagName.toLowerCase(),
		);
	};

	const everywhere: Box = {
		left: Number.NEGATIVE_INFINITY,
		top: Number.NEGATIVE_INFINITY,
		right: Number.POSITIVE_INFINITY,
		bottom: Number.POSITIVE_INFINITY,
	};
	const intersect = (a: Box, b: Box): Box => ({
		left: Math.max(a.left, b.left),
		top: Math.max(a.top, b.top),
		right: Math.min(a.right, b.right),
		bottom: Math.min(a.bottom, b.bottom),
	});
	const isEmpty = (box: Box) =>
		box.right - box.left < 2 || box.bottom - box.top < 2;
	/** Whether part of it is outside of a box, by more pixels than nobody sees. */
	const isOutside = (part: Box, box: Box, spare = 1) =>
		part.left < box.left - 1 ||
		part.right > box.right + 1 ||
		part.top < box.top - spare ||
		part.bottom > box.bottom + spare;
	/** The same for a line of text, whose letters rarely reach its upper and lower edges. */
	const isCutOff = (line: Box, box: Box) =>
		isOutside(line, box, (line.bottom - line.top) * 0.3);

	/** The window in front, if one is open. What comes after it is on top of it, such as its menus. */
	const front = elements
		.filter((element) =>
			element.matches(
				"[role=dialog][data-state=open]:not([data-radix-popper-content-wrapper] *)",
			),
		)
		.at(-1);
	/** Whether the player could see it, unless it's further down: not what's folded away, or behind a window. */
	const isShown = (element: Element) =>
		!element.closest("[inert]") &&
		!(
			front &&
			front.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING
		) &&
		element.checkVisibility({
			opacityProperty: true,
			visibilityProperty: true,
		});

	const frames = new Map<Element | null, Frame>([
		[null, { shown: everywhere, reachable: everywhere, short: everywhere }],
	]);
	const getFrame = (element: Element | null): Frame => {
		const known = frames.get(element);
		if (known || !element) return known as Frame;
		const style = getComputedStyle(element);
		let frame = getFrame(
			style.position === "fixed" ? null : element.parentElement,
		);
		// The page scrolls, so nothing is cut off by it.
		if (element !== root && element !== document.body) {
			const edges = element.getBoundingClientRect();
			const { overflowX, overflowY } = style;
			const cut = {
				...everywhere,
				...(overflowX !== "visible" && {
					left: edges.left,
					right: edges.right,
				}),
				...(overflowY !== "visible" && {
					top: edges.top,
					bottom: edges.bottom,
				}),
			};
			const shown = intersect(frame.shown, cut);
			if (/auto|scroll/.test(`${overflowX} ${overflowY}`)) {
				frame = { ...frame, shown, reachable: everywhere };
			} else if (
				style.textOverflow === "ellipsis" ||
				style.webkitLineClamp !== "none"
			) {
				frame = { ...frame, shown, short: intersect(frame.short, cut) };
			} else {
				frame = { ...frame, shown, reachable: intersect(frame.reachable, cut) };
			}
		}
		frames.set(element, frame);
		return frame;
	};
	/** What stays in its place while the page scrolls, such as a window, or null for the page itself. */
	const getLayer = (element: Element | null): Element | null =>
		!element || /fixed|sticky/.test(getComputedStyle(element).position)
			? element
			: getLayer(element.parentElement);

	if (root.scrollWidth > width + 1) {
		problems.add(`The page is ${root.scrollWidth - width}px too wide`);
	}
	for (const element of elements) {
		const { overflowX, overflowY } = getComputedStyle(element);
		const isTooWide = element.scrollWidth > element.clientWidth + 1;
		const isTooHigh = element.scrollHeight > element.clientHeight + 1;
		if (isTooWide && /auto|scroll/.test(overflowX) && isShown(element)) {
			problems.add(`${name(element)} scrolls sideways`);
		}
		if (!element.matches("[role=dialog]") || !isShown(element)) continue;
		const box = element.getBoundingClientRect();
		const screen = { left: 0, top: 0, right: width, bottom: height };
		const inner = { left: 8, top: 8, right: width - 8, bottom: height - 8 };
		if (isOutside(box, screen)) {
			problems.add(`The window ${name(element)} isn't all on the screen`);
		} else if (
			element.matches("[data-slot=dialog-content]") &&
			isOutside(box, inner) &&
			// Some take all of the screen on phones.
			isOutside(screen, box)
		) {
			problems.add(
				`The window ${name(element)} touches the edge of the screen`,
			);
		}
		// The browser still scrolls it, to what gets the focus for example, and the player can't scroll back.
		if (
			(overflowX === "hidden" && isTooWide) ||
			(overflowY === "hidden" && isTooHigh)
		) {
			problems.add(`The window ${name(element)} has too little room`);
		}
	}

	/** Every line of text that's on show. */
	const lines: {
		node: Node;
		text: string;
		/** The part that's on show. */
		box: Box;
		/** How high all of it is. */
		height: number;
		layer: Element | null;
	}[] = [];
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	const range = document.createRange();
	while (walker.nextNode()) {
		const node = walker.currentNode;
		const parent = node.parentElement;
		if (!parent || !node.textContent?.trim() || !isShown(parent)) continue;
		const { shown, reachable, short } = getFrame(parent);
		const text = quote(node.textContent);
		range.selectNodeContents(node);
		for (const line of range.getClientRects()) {
			const box = intersect(line, shown);
			// What's cut off altogether is scrolled away, or only there for screen readers.
			if (isEmpty(box)) continue;
			const rest = intersect(line, short);
			if (isCutOff(rest, reachable)) problems.add(`${text} is cut off`);
			if (rest.left < -1 || rest.right > width + 1) {
				problems.add(`${text} goes beyond the edge of the screen`);
			}
			const button = parent.closest("button, a, [role=option]");
			if (button && isCutOff(rest, button.getBoundingClientRect())) {
				problems.add(`${text} sticks out of its button`);
			}
			lines.push({
				node,
				text,
				box,
				height: line.height,
				layer: getLayer(parent),
			});
		}
	}
	lines.sort((a, b) => a.box.top - b.box.top);
	lines.forEach((one, index) => {
		for (const other of lines.slice(index + 1)) {
			if (other.box.top >= one.box.bottom) break;
			// A name that ends with three dots has its line twice: with them, and all of it.
			if (other.node === one.node || other.layer !== one.layer) continue;
			const shared = intersect(one.box, other.box);
			// Lines of a text overlap a little, which is most of what's left of one that's nearly scrolled away.
			const lower = Math.min(one.height, other.height);
			if (
				shared.right - shared.left > 2 &&
				shared.bottom - shared.top > lower * 0.4
			) {
				problems.add(`${one.text} and ${other.text} cover each other`);
			}
		}
	});

	const buttons = elements
		.filter((element) =>
			element.matches(
				"button:not(:disabled), a[href], input, textarea, [role=option]",
			),
		)
		.filter(isShown);

	// Those next to each other in a row are level, unless one of them is as high as several rows.
	buttons.forEach((button, index) => {
		const one = button.getBoundingClientRect();
		for (const next of buttons.slice(index + 1)) {
			const other = next.getBoundingClientRect();
			const gap =
				Math.max(one.left, other.left) - Math.min(one.right, other.right);
			const higher = Math.max(one.height, other.height);
			if (higher > Math.min(one.height, other.height) * 2) continue;
			const difference =
				Math.abs(one.top + one.bottom - other.top - other.bottom) / 2;
			if (gap < 0 || gap > 48 || difference < 0.6 || difference > 8) continue;
			let row = button.parentElement;
			while (row && !row.contains(next)) row = row.parentElement;
			if (row && row.getBoundingClientRect().height <= higher * 2) {
				problems.add(
					`${name(button)} is ${difference.toFixed(1)}px off ${name(next)}`,
				);
			}
		}
	});

	if (matchMedia("(pointer: coarse)").matches) {
		// iPhones zoom in on a field with smaller text once the player types in it, and stay that way.
		for (const field of buttons) {
			if (!field.matches("input:not([type=checkbox]), textarea")) continue;
			const size = Number.parseFloat(getComputedStyle(field).fontSize);
			if (size < 16) problems.add(`The text in ${name(field)} is ${size}px`);
		}

		// A finger covers 24px around the middle of what it presses, so nothing else may be that close. What's partly
		// scrolled away isn't where it seems to be.
		const targets = buttons
			.filter(
				(button) =>
					!isOutside(
						button.getBoundingClientRect(),
						getFrame(button.parentElement).shown,
					),
			)
			.map((button) => {
				const { left, top, right, bottom } = button.getBoundingClientRect();
				const x = (left + right) / 2;
				const y = (top + bottom) / 2;
				return {
					button,
					box: { left, top, right, bottom },
					middle: { left: x, top: y, right: x, bottom: y },
					isSmall: Math.min(right - left, bottom - top) < 23.5,
					layer: getLayer(button),
				};
			});
		const measure = (a: Box, b: Box) =>
			Math.hypot(
				Math.max(a.left - b.right, b.left - a.right, 0),
				Math.max(a.top - b.bottom, b.top - a.bottom, 0),
			);
		for (const one of targets) {
			// A link within a sentence can't be larger than its text.
			const isInText = getComputedStyle(one.button).display === "inline";
			if (!one.isSmall || isInText) continue;
			for (const other of targets) {
				if (
					other.layer !== one.layer ||
					other.button.contains(one.button) ||
					one.button.contains(other.button)
				) {
					continue;
				}
				const isTooClose =
					measure(one.middle, other.box) < 11.5 ||
					(other.isSmall && measure(one.middle, other.middle) < 23.5);
				if (isTooClose) {
					problems.add(
						`${name(one.button)} is too close to ${name(other.button)} for a finger`,
					);
				}
			}
		}
	}

	// Every button can be pressed, once the player has scrolled to it.
	const boxes = [root, ...elements];
	const places = boxes.map(({ scrollTop }) => scrollTop);
	for (const button of buttons) {
		button.scrollIntoView({ block: "center", behavior: "instant" });
		const { left, top, right, bottom } = button.getBoundingClientRect();
		if (right - left < 4 || bottom - top < 4) continue;
		const covering = document.elementFromPoint(
			(left + right) / 2,
			(top + bottom) / 2,
		);
		if (covering && button.contains(covering)) continue;
		// What stays in its place covers different parts of the page while it scrolls, and the header of phones is above
		// the screen until the player scrolls up.
		const layer = getLayer(button);
		if (covering ? getLayer(covering) !== layer : layer) continue;
		problems.add(
			`${name(button)} can't be pressed${covering ? `, because of ${name(covering)}` : ""}`,
		);
	}
	boxes.forEach((box, index) => {
		const place = places[index] ?? 0;
		if (box.scrollTop !== place) box.scrollTop = place;
	});

	return [...problems];
}
