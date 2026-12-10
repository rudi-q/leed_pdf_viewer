import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/**
 * Find-in-document (Cmd/Ctrl+F). The test PDF is built in memory so the
 * expected matches are known exactly:
 *   "fox": page 1 ×1, page 3 ×3, page 5 ×2  → 6 total
 */
async function buildSearchPdf(): Promise<Buffer> {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const pages = [
		['Page one introduction.', 'The quick brown fox jumps over the lazy dog.'],
		[
			'Second page talks about the Café and crème brûlée.',
			'A long phrase that wraps across',
			'two lines right here.'
		],
		['Third page: fox, Fox, FOX appear three times.'],
		['Fourth page has no match for the animal.'],
		['Fifth page: the final fox.', 'Another fox here.']
	];
	for (const lines of pages) {
		const page = doc.addPage([612, 792]);
		lines.forEach((line, i) => page.drawText(line, { x: 72, y: 700 - i * 24, size: 14, font }));
	}
	return Buffer.from(await doc.save());
}

const findInput = (page: Page) => page.getByRole('textbox', { name: 'Find in document' });
const findStatus = (page: Page) => page.locator('[role="search"] [aria-live]');
const pageInput = (page: Page) => page.locator('#pdf-page-input');
const activeHighlights = (page: Page) => page.locator('.bg-search-active\\/45');

async function openFind(page: Page) {
	await page.keyboard.press('ControlOrMeta+f');
	await expect(findInput(page)).toBeFocused();
}

async function loadSearchPdf(page: Page) {
	await page.goto('/');
	await page
		.locator('input[type="file"]')
		.first()
		.setInputFiles({
			name: 'search-test.pdf',
			mimeType: 'application/pdf',
			buffer: await buildSearchPdf()
		});
	await expect(pageInput(page)).toHaveValue('1', { timeout: 15_000 });
}

test.describe('Find in document (touch)', () => {
	test('opens from the More options menu', async ({ page, isMobile }) => {
		test.skip(!isMobile, 'The More options menu only shows on small screens');
		await loadSearchPdf(page);

		await page.getByRole('button', { name: 'More options' }).click();
		await page.getByRole('button', { name: 'Find in document' }).click();

		await expect(findInput(page)).toBeFocused();
		await findInput(page).fill('fox');
		await expect(findStatus(page)).toHaveText('1 of 6');
		await expect(findInput(page)).toBeInViewport({ ratio: 1 });

		await page.getByRole('button', { name: 'Next match' }).click();
		await expect(findStatus(page)).toHaveText('2 of 6');
		await expect(pageInput(page)).toHaveValue('3');
	});
});

test.describe('Find in document', () => {
	test.beforeEach(async ({ page, isMobile }) => {
		test.skip(isMobile, 'Keyboard shortcuts; touch entry point is covered above');
		await loadSearchPdf(page);
	});

	test('counts matches across pages and steps through them', async ({ page }) => {
		await openFind(page);
		await findInput(page).fill('fox');

		await expect(findStatus(page)).toHaveText('1 of 6');
		await expect(pageInput(page)).toHaveValue('1');
		await expect(activeHighlights(page)).toHaveCount(1);

		await findInput(page).press('Enter');
		await expect(findStatus(page)).toHaveText('2 of 6');
		await expect(pageInput(page)).toHaveValue('3');

		// Wraps from the last match back to the first
		for (let i = 0; i < 4; i++) await findInput(page).press('Enter');
		await expect(findStatus(page)).toHaveText('6 of 6');
		await expect(pageInput(page)).toHaveValue('5');
		await findInput(page).press('Enter');
		await expect(findStatus(page)).toHaveText('1 of 6');
		await expect(pageInput(page)).toHaveValue('1');

		// Shift+Enter goes back, wrapping to the end
		await findInput(page).press('Shift+Enter');
		await expect(findStatus(page)).toHaveText('6 of 6');
		await expect(pageInput(page)).toHaveValue('5');
	});

	test('ignores case and accents, and matches across line breaks', async ({ page }) => {
		await openFind(page);

		await findInput(page).fill('CREME BRULEE');
		await expect(findStatus(page)).toHaveText('1 of 1');
		await expect(pageInput(page)).toHaveValue('2');

		await findInput(page).fill('across two');
		await expect(findStatus(page)).toHaveText('1 of 1');
		// One highlight per line the phrase spans
		await expect(activeHighlights(page)).toHaveCount(2);
	});

	test('reports no matches', async ({ page }) => {
		await openFind(page);
		await findInput(page).fill('zebra');
		await expect(findStatus(page)).toHaveText('No matches');
		await expect(page.getByRole('button', { name: 'Next match' })).toBeDisabled();
	});

	test('clear button empties the query and keeps focus', async ({ page }) => {
		await openFind(page);
		await findInput(page).fill('fox');
		await expect(activeHighlights(page)).toHaveCount(1);

		await page.getByRole('button', { name: 'Clear search' }).click();
		await expect(findInput(page)).toHaveValue('');
		await expect(findInput(page)).toBeFocused();
		await expect(activeHighlights(page)).toHaveCount(0);
	});

	test('Escape closes the bar and clears highlights; reopening keeps the query', async ({
		page
	}) => {
		await openFind(page);
		await findInput(page).fill('fox');
		await expect(activeHighlights(page)).toHaveCount(1);

		await findInput(page).press('Escape');
		await expect(findInput(page)).toHaveCount(0);
		await expect(activeHighlights(page)).toHaveCount(0);

		await openFind(page);
		await expect(findInput(page)).toHaveValue('fox');
		await expect(findStatus(page)).toHaveText(/of 6$/);
	});

	test('typing in the find bar does not trigger tool shortcuts', async ({ page }) => {
		await openFind(page);
		// "t" toggles thumbnails and "p" presentation mode when not typing
		await findInput(page).pressSequentially('tp');
		await expect(findInput(page)).toHaveValue('tp');
		await expect(pageInput(page)).toBeVisible(); // presentation mode hides the page pill
	});
});
