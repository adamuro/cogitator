import { describe, expect, it } from "@jest/globals";
import {
	CAPTION_GAP,
	CAPTION_SPILL,
	placeCaptions,
	shortenName,
} from "../captions";

describe("shortenName", () => {
	it("leaves out the words that it shares with the name before", () => {
		expect(shortenName("Khorne Berzerker Champion", "Khorne Berzerkers")).toBe(
			"Champion",
		);
		expect(shortenName("Intercessor Sergeant", "Intercessor")).toBe("Sergeant");
		expect(shortenName("Breacher + shield drone", "Breacher")).toBe(
			"+ shield drone",
		);
	});

	it("keeps names that share nothing with the one before, or come first", () => {
		expect(shortenName("Captain", "Intercessor")).toBe("Captain");
		expect(shortenName("Khorne Berzerkers")).toBe("Khorne Berzerkers");
	});

	it("keeps the last word", () => {
		expect(shortenName("Breacher", "Breacher + shield drone")).toBe("Breacher");
		expect(shortenName("Intercessors", "Intercessor")).toBe("Intercessors");
	});

	it("only leaves out words from the start", () => {
		expect(shortenName("Fire Warrior Shas'ui", "Strike Fire Warriors")).toBe(
			"Fire Warrior Shas'ui",
		);
	});
});

describe("placeCaptions", () => {
	it("gives each group its full name where it fits", () => {
		const slots = [
			{ start: 0, end: 300, full: 120, short: 120 },
			{ start: 316, end: 500, full: 175, short: 60 },
		];
		expect(placeCaptions(slots)).toEqual([
			{ isShort: false, shift: 0 },
			{ isShort: false, shift: 0 },
		]);
	});

	it("gives a group its short name where the full one doesn't fit", () => {
		const slots = [
			{ start: 0, end: 300, full: 120, short: 120 },
			{ start: 316, end: 450, full: 175, short: 60 },
		];
		expect(placeCaptions(slots)[1]).toEqual({ isShort: true, shift: 0 });
	});

	it("starts a short name before its group to end where its room ends", () => {
		const slots = [
			{ start: 0, end: 280, full: 120, short: 120 },
			{ start: 296, end: 324, full: 175, short: 60 },
		];
		const shift = 296 + 60 - (324 + CAPTION_SPILL);
		expect(placeCaptions(slots)[1]).toEqual({ isShort: true, shift });
	});

	it("leaves room for the caption before", () => {
		const slots = [
			{ start: 0, end: 100, full: 90, short: 90 },
			{ start: 116, end: 130, full: 175, short: 60 },
		];
		// The second caption would need to start 38 before its group, but the first one ends 26 before it.
		expect(placeCaptions(slots)[1]).toEqual({
			isShort: true,
			shift: 116 - (90 + CAPTION_GAP),
		});
	});

	it("doesn't start the first caption before the chart", () => {
		const slots = [{ start: 0, end: 40, full: 120, short: 120 }];
		expect(placeCaptions(slots)).toEqual([{ isShort: true, shift: 0 }]);
	});
});
