import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';

/**
 * Find-in-document helpers: extract and cache each page's text, match a query
 * against it (case- and accent-insensitive), and map matches back to rectangles
 * on the rendered page.
 */

/** The parts of a pdf.js TextItem that search needs. */
export interface SearchTextItem {
	str: string;
	/** [a, b, c, d, e, f] text-space → PDF user-space matrix */
	transform: number[];
	/** Advance width of the whole string, in PDF user-space units */
	width: number;
	hasEOL?: boolean;
	/** CSS font family pdf.js reports for this run, used to measure glyph widths */
	fontFamily?: string;
}

/** Measures how wide `text` would render in `fontFamily` (any unit; only ratios are used). */
export type TextMeasurer = (text: string, fontFamily: string | undefined) => number;

/** One page's searchable text, plus a map from each searchable char back to its source. */
export interface PageText {
	items: SearchTextItem[];
	/** Normalized (lowercased, accent-stripped, whitespace-collapsed) page text */
	text: string;
	/** For each char of `text`: index into `items`, or -1 for a synthesized separator */
	charItem: Int32Array;
	/** For each char of `text`: char offset within that item's `str` */
	charOffset: Int32Array;
}

export interface SearchMatch {
	page: number;
	/** Start index into PageText.text */
	start: number;
	/** End index (exclusive) into PageText.text */
	end: number;
}

/** A highlight rectangle in viewport (CSS px) coordinates. */
export interface HighlightRect {
	left: number;
	top: number;
	width: number;
	height: number;
}

/** Converts a PDF user-space point to viewport coordinates (pdf.js PageViewport). */
export interface PointConverter {
	convertToViewportPoint(x: number, y: number): number[];
}

const COMBINING_MARKS = /\p{M}/gu;
const WHITESPACE = /\s/;

/** Lowercase and strip accents so "Café" matches "cafe". May change length (ligatures, ß). */
export function normalizeForSearch(s: string): string {
	return s.normalize('NFKD').replace(COMBINING_MARKS, '').toLowerCase();
}

/**
 * Build the searchable text for a page. Whitespace runs collapse to a single
 * space, and line ends (hasEOL) become spaces so phrases match across lines.
 */
export function buildPageText(items: SearchTextItem[]): PageText {
	let text = '';
	const charItem: number[] = [];
	const charOffset: number[] = [];

	const pushSpace = (item: number, offset: number) => {
		if (text.length === 0 || text[text.length - 1] === ' ') return;
		text += ' ';
		charItem.push(item);
		charOffset.push(offset);
	};

	items.forEach((item, itemIndex) => {
		const str = item.str ?? '';
		for (let i = 0; i < str.length; i++) {
			const ch = str[i];
			if (WHITESPACE.test(ch)) {
				pushSpace(itemIndex, i);
				continue;
			}
			for (const n of normalizeForSearch(ch)) {
				text += n;
				charItem.push(itemIndex);
				charOffset.push(i);
			}
		}
		if (item.hasEOL) pushSpace(-1, 0);
	});

	return {
		items,
		text,
		charItem: Int32Array.from(charItem),
		charOffset: Int32Array.from(charOffset)
	};
}

/** Normalize a user query the same way page text is normalized. */
export function normalizeQuery(query: string): string {
	return normalizeForSearch(query.trim()).replace(/\s+/g, ' ');
}

/** All non-overlapping matches of an already-normalized query in a page. */
export function findInPage(
	pageText: PageText,
	normalizedQuery: string,
	page: number
): SearchMatch[] {
	const matches: SearchMatch[] = [];
	if (!normalizedQuery) return matches;
	let from = 0;
	for (;;) {
		const start = pageText.text.indexOf(normalizedQuery, from);
		if (start === -1) break;
		const end = start + normalizedQuery.length;
		matches.push({ page, start, end });
		from = end;
	}
	return matches;
}

/**
 * Fraction of an item's advance width taken up by its first `chars` characters.
 * With a measurer, uses real glyph widths (scaled to the PDF's own width);
 * otherwise assumes equal-width characters.
 */
function advanceFraction(item: SearchTextItem, chars: number, measure?: TextMeasurer): number {
	const len = item.str.length;
	if (chars <= 0) return 0;
	if (chars >= len) return 1;
	if (measure) {
		const total = measure(item.str, item.fontFamily);
		if (total > 0) return measure(item.str.slice(0, chars), item.fontFamily) / total;
	}
	return chars / len;
}

/**
 * Highlight rectangles for one match. A match spanning several text items
 * (e.g. across a line break) yields one rectangle per item.
 *
 * Pass `measure` to place highlights by real glyph widths; without it, char
 * positions are estimated assuming equal-width characters.
 */
export function matchRects(
	pageText: PageText,
	match: SearchMatch,
	viewport: PointConverter,
	measure?: TextMeasurer
): HighlightRect[] {
	// Group the matched chars by item: itemIndex → [minOffset, maxOffset]
	const spans = new Map<number, [number, number]>();
	for (let i = match.start; i < match.end; i++) {
		const item = pageText.charItem[i];
		if (item < 0) continue;
		const offset = pageText.charOffset[i];
		const span = spans.get(item);
		if (span) {
			span[0] = Math.min(span[0], offset);
			span[1] = Math.max(span[1], offset);
		} else {
			spans.set(item, [offset, offset]);
		}
	}

	const rects: HighlightRect[] = [];
	for (const [itemIndex, [first, last]] of spans) {
		const item = pageText.items[itemIndex];
		const len = item.str.length;
		if (!len || !item.transform) continue;

		const [a, b, c, d, e, f] = item.transform;
		const runLength = Math.hypot(a, b) || 1; // font size along the baseline
		const fontHeight = Math.hypot(c, d) || runLength;
		const ux = a / runLength; // unit vector along the baseline
		const uy = b / runLength;
		const nx = c / fontHeight; // unit vector "up" from the baseline
		const ny = d / fontHeight;

		const x0 = item.width * advanceFraction(item, first, measure);
		const x1 = item.width * advanceFraction(item, last + 1, measure);
		// Cover descenders and ascenders: roughly 25% below, 95% above the baseline
		const y0 = -0.25 * fontHeight;
		const y1 = 0.95 * fontHeight;

		const xs: number[] = [];
		const ys: number[] = [];
		for (const [along, up] of [
			[x0, y0],
			[x1, y0],
			[x0, y1],
			[x1, y1]
		]) {
			const [vx, vy] = viewport.convertToViewportPoint(
				e + ux * along + nx * up,
				f + uy * along + ny * up
			);
			xs.push(vx);
			ys.push(vy);
		}
		const left = Math.min(...xs);
		const top = Math.min(...ys);
		rects.push({ left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top });
	}
	return rects;
}

/**
 * Browser text measurer backed by a shared offscreen canvas. Returns undefined
 * where canvas isn't available (SSR, tests), so callers fall back to estimates.
 */
export function createCanvasMeasurer(): TextMeasurer | undefined {
	if (typeof document === 'undefined') return undefined;
	const ctx = document.createElement('canvas').getContext('2d');
	if (!ctx) return undefined;
	let currentFont = '';
	return (text, fontFamily) => {
		const font = `100px ${fontFamily || 'sans-serif'}`;
		if (font !== currentFont) {
			ctx.font = font;
			currentFont = font;
		}
		return ctx.measureText(text).width;
	};
}

/** Per-document cache of page text, so repeat searches don't re-extract. */
const pageTextCache = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageText>>>();

export function getPageText(doc: PDFDocumentProxy, pageNumber: number): Promise<PageText> {
	let docCache = pageTextCache.get(doc);
	if (!docCache) {
		docCache = new Map();
		pageTextCache.set(doc, docCache);
	}
	let cached = docCache.get(pageNumber);
	if (!cached) {
		cached = doc
			.getPage(pageNumber)
			.then((page) => page.getTextContent())
			.then((content) =>
				buildPageText(
					content.items
						// Skip TextMarkedContent entries; they carry no text
						.filter((item): item is TextItem => 'str' in item)
						.map((item) => ({ ...item, fontFamily: content.styles[item.fontName]?.fontFamily }))
				)
			);
		// Don't cache failures; a later search can retry the page
		cached.catch(() => docCache!.delete(pageNumber));
		docCache.set(pageNumber, cached);
	}
	return cached;
}

/**
 * Search every page in order, reporting progress as each page completes so the
 * UI can show results while long documents are still being scanned.
 * Stops early when `isCancelled` returns true.
 */
export async function searchDocument(
	doc: PDFDocumentProxy,
	query: string,
	onPage: (pageMatches: SearchMatch[], pageNumber: number) => void,
	isCancelled: () => boolean
): Promise<void> {
	const normalized = normalizeQuery(query);
	if (!normalized) return;
	for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
		if (isCancelled()) return;
		let pageText: PageText;
		try {
			pageText = await getPageText(doc, pageNumber);
		} catch (error) {
			console.warn(`Search: could not read text on page ${pageNumber}`, error);
			continue;
		}
		if (isCancelled()) return;
		onPage(findInPage(pageText, normalized, pageNumber), pageNumber);
	}
}

/** Index of the first match on or after `page`, wrapping to 0. -1 if there are none. */
export function firstMatchFromPage(matches: SearchMatch[], page: number): number {
	if (matches.length === 0) return -1;
	const index = matches.findIndex((m) => m.page >= page);
	return index === -1 ? 0 : index;
}
