/** An element of an XML document, with its attributes and the elements in it. Text is left out. */
export interface XmlElement {
	name: string;
	attributes: Record<string, string>;
	children: XmlElement[];
}

/** Tags, and what isn't an element: comments, CDATA, declarations and instructions. */
const TOKEN =
	/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
};

/**
 * Reads the elements of an XML document, such as a BattleScribe roster. It only reads what a roster needs: the elements,
 * their attributes and how they're nested. Throws if there's no element.
 */
export function parseXml(text: string): XmlElement {
	const root: XmlElement = { name: "", attributes: {}, children: [] };
	const open = [root];
	for (const [, closing, name, attributes = "", selfClosing] of text.matchAll(
		TOKEN,
	)) {
		if (!name) continue;
		if (closing) {
			for (let index = open.length - 1; index > 0; index--) {
				if (open[index]?.name === name) {
					open.length = index;
					break;
				}
			}
			continue;
		}
		const element: XmlElement = {
			name,
			attributes: readAttributes(attributes),
			children: [],
		};
		open.at(-1)?.children.push(element);
		if (!selfClosing) open.push(element);
	}
	const [document] = root.children;
	if (!document) throw new Error("The file has no XML elements.");
	return document;
}

function readAttributes(text: string): Record<string, string> {
	const attributes: Record<string, string> = {};
	for (const [, name = "", double, single] of text.matchAll(ATTRIBUTE)) {
		attributes[name] = decode(double ?? single ?? "");
	}
	return attributes;
}

function decode(text: string): string {
	return text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code: string) => {
		if (code.startsWith("#x") || code.startsWith("#X")) {
			return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
		}
		if (code.startsWith("#"))
			return String.fromCodePoint(Number(code.slice(1)));
		return ENTITIES[code] ?? entity;
	});
}

/** The elements in an element with a name, such as the "selection" elements in "selections". */
export function getChildren(
	element: XmlElement,
	...path: string[]
): XmlElement[] {
	return path.reduce<XmlElement[]>(
		(elements, name) =>
			elements.flatMap(({ children }) =>
				children.filter((child) => child.name === name),
			),
		[element],
	);
}
