import { describe, expect, it } from 'vitest';
import {
	buildPageText,
	findInPage,
	firstMatchFromPage,
	matchRects,
	normalizeQuery,
	type SearchTextItem
} from '../../../src/lib/utils/pdfSearch';

// Horizontal 10pt text at (x, y), 6 units per char
function item(str: string, x = 0, y = 100, hasEOL = false): SearchTextItem {
	return { str, transform: [10, 0, 0, 10, x, y], width: str.length * 6, hasEOL };
}

// Identity viewport: viewport coords = PDF coords
const identity = { convertToViewportPoint: (x: number, y: number) => [x, y] };

describe('buildPageText', () => {
	it('lowercases, strips accents and collapses whitespace', () => {
		const page = buildPageText([item('Café   Crème')]);
		expect(page.text).toBe('cafe creme');
	});

	it('turns line ends into spaces so phrases match across lines', () => {
		const page = buildPageText([item('hello', 0, 100, true), item('world', 0, 80)]);
		expect(page.text).toBe('hello world');
	});

	it('maps each char back to its item and offset', () => {
		const page = buildPageText([item('ab'), item('cd')]);
		expect(page.text).toBe('abcd');
		expect(Array.from(page.charItem)).toEqual([0, 0, 1, 1]);
		expect(Array.from(page.charOffset)).toEqual([0, 1, 0, 1]);
	});

	it('expands ligatures so "fi" matches the ﬁ glyph', () => {
		const page = buildPageText([item('ﬁle')]);
		expect(page.text).toBe('file');
		expect(Array.from(page.charOffset)).toEqual([0, 0, 1, 2]);
	});
});

describe('findInPage', () => {
	it('finds every non-overlapping match', () => {
		const page = buildPageText([item('aaaa')]);
		expect(findInPage(page, 'aa', 1)).toEqual([
			{ page: 1, start: 0, end: 2 },
			{ page: 1, start: 2, end: 4 }
		]);
	});

	it('matches case- and accent-insensitively via normalizeQuery', () => {
		const page = buildPageText([item('Résumé attached')]);
		expect(findInPage(page, normalizeQuery('  RESUME '), 3)).toEqual([
			{ page: 3, start: 0, end: 6 }
		]);
	});

	it('returns nothing for an empty query', () => {
		expect(findInPage(buildPageText([item('abc')]), '', 1)).toEqual([]);
	});
});

describe('matchRects', () => {
	it('places a highlight proportionally inside the item', () => {
		const page = buildPageText([item('hello world', 50, 100)]);
		const [match] = findInPage(page, 'world', 1);
		const [rect] = matchRects(page, match, identity);
		expect(rect.left).toBeCloseTo(50 + 6 * 6);
		expect(rect.width).toBeCloseTo(5 * 6);
		expect(rect.top).toBeCloseTo(100 - 2.5);
		expect(rect.height).toBeCloseTo(12);
	});

	it('returns one rect per item for a match spanning a line break', () => {
		const page = buildPageText([item('hello', 0, 100, true), item('world', 0, 80)]);
		const [match] = findInPage(page, 'lo wo', 1);
		expect(matchRects(page, match, identity)).toHaveLength(2);
	});

	it('uses measured glyph widths when a measurer is given', () => {
		// "iiW": two narrow glyphs then a wide one; item is 30 units wide
		const page = buildPageText([{ ...item('iiW'), width: 30 }]);
		const [match] = findInPage(page, 'w', 1);
		const widths: Record<string, number> = { i: 1, W: 8 };
		const measure = (text: string) => [...text].reduce((sum, ch) => sum + widths[ch], 0);
		const [rect] = matchRects(page, match, identity, measure);
		expect(rect.left).toBeCloseTo(30 * (2 / 10));
		expect(rect.width).toBeCloseTo(30 * (8 / 10));
	});

	it('runs points through the viewport transform', () => {
		const page = buildPageText([item('abc', 0, 0)]);
		const [match] = findInPage(page, 'abc', 1);
		const flipped = { convertToViewportPoint: (x: number, y: number) => [x * 2, 500 - y * 2] };
		const [rect] = matchRects(page, match, flipped);
		expect(rect.left).toBeCloseTo(0);
		expect(rect.width).toBeCloseTo(36);
		expect(rect.top).toBeCloseTo(500 - 19);
	});
});

describe('firstMatchFromPage', () => {
	const matches = [
		{ page: 2, start: 0, end: 1 },
		{ page: 5, start: 0, end: 1 }
	];

	it('picks the first match on or after the page', () => {
		expect(firstMatchFromPage(matches, 3)).toBe(1);
		expect(firstMatchFromPage(matches, 2)).toBe(0);
	});

	it('wraps to the start when no later match exists', () => {
		expect(firstMatchFromPage(matches, 9)).toBe(0);
	});

	it('returns -1 with no matches', () => {
		expect(firstMatchFromPage([], 1)).toBe(-1);
	});
});
