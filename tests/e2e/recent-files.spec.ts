import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

/**
 * Recent files on the start screen (desktop app only). The desktop bridge is
 * faked: the Rust commands (src-tauri/src/recent_files.rs) are covered by
 * `cargo test`; this checks the list, opening, thumbnails and missing files.
 */

const WORK = '/Users/me/Documents/Work/Quarterly-Report.pdf';
const SCHOOL = '/Users/me/Documents/School/Lecture-Notes.pdf';
const GONE = '/Users/me/Downloads/Gone.pdf';

async function buildPdf(title: string): Promise<number[]> {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.HelveticaBold);
	doc.addPage([612, 792]).drawText(title, { x: 50, y: 700, size: 32, font });
	return [...(await doc.save())];
}

async function fakeDesktopApp(page: Page, seed: object[]) {
	const pdfs: Record<string, number[]> = {
		[WORK]: await buildPdf('Quarterly Report'),
		[SCHOOL]: await buildPdf('Lecture Notes')
	};
	await page.addInitScript(
		({ pdfs, seed }) => {
			if (!sessionStorage.getItem('seeded')) {
				sessionStorage.setItem('seeded', '1');
				localStorage.setItem('leedpdf-recent-files', JSON.stringify(seed));
			}
			(window as any).__TAURI_INTERNALS__ = {
				transformCallback: () => Math.floor(Math.random() * 1e9),
				unregisterCallback: () => {},
				invoke: async (cmd: string, args: any) => {
					if (cmd === 'resolve_recent_file') {
						if (!(args.path in pdfs)) throw 'File not found';
						return { path: args.path, refreshedBookmark: null };
					}
					if (cmd === 'read_recent_file') return new Uint8Array(pdfs[args.path]).buffer;
					if (cmd === 'create_file_bookmark') return [0, 1];
					if (cmd.startsWith('plugin:event|listen')) return 1;
					if (cmd.includes('license')) return true; // non-Mac desktop builds check a license
					return null;
				}
			};
		},
		{ pdfs, seed }
	);
}

const seedEntry = (path: string, minutesAgo: number) => ({
	path,
	name: path.split('/').pop(),
	bookmark: 'AAE=',
	lastOpenedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString()
});

const recents = (page: Page) => page.getByRole('region', { name: 'Recent files' });

const waitForThumbnail = (page: Page, name: string) =>
	page.waitForFunction(
		(name) =>
			JSON.parse(localStorage.getItem('leedpdf-recent-files') || '[]').find(
				(entry: { name: string; thumbnail?: string }) => entry.name === name
			)?.thumbnail,
		name,
		{ timeout: 15_000 }
	);

test.describe('Recent files (desktop)', () => {
	test.beforeEach(({ isMobile }) => {
		test.skip(isMobile, 'Desktop app only');
	});

	test('is not shown on the web', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('button', { name: 'Choose file' })).toBeVisible();
		await expect(recents(page)).toHaveCount(0);
	});

	test('opens files, moves them to the top, and drops missing ones', async ({ page }) => {
		await fakeDesktopApp(page, [
			seedEntry(WORK, 7),
			seedEntry(SCHOOL, 60 * 26),
			seedEntry(GONE, 60 * 24 * 5)
		]);
		await page.goto('/');

		const section = recents(page);
		await expect(section.getByRole('listitem')).toHaveCount(3);
		await expect(section.getByRole('listitem').first()).toContainText(/7m ago\s*·\s*Work/);

		await section.getByRole('button', { name: /^Gone\.pdf/ }).click();
		await expect(page.getByText(/was moved, deleted/)).toBeVisible();
		await expect(section.getByRole('listitem')).toHaveCount(2);

		await section.getByRole('button', { name: /^Lecture-Notes\.pdf/ }).click();
		await expect(page.locator('#pdf-page-input')).toHaveValue('1', { timeout: 15_000 });
		await waitForThumbnail(page, 'Lecture-Notes.pdf');

		await page.goto('/');
		const first = section.getByRole('listitem').first();
		await expect(first).toContainText('Lecture-Notes.pdf');
		await expect(first).toContainText('Just now');
		await expect(first.locator('img')).toHaveCount(1);
	});

	test('replaces the welcome screen with a compact one', async ({ page }) => {
		await fakeDesktopApp(page, [seedEntry(WORK, 7)]);
		await page.goto('/');

		await expect(recents(page)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Choose file' })).toHaveCount(0);
		await expect(page.getByText('Draw, Highlight and add Notes')).toHaveCount(0);
		for (const label of [
			'Open file',
			'New blank',
			'Templates',
			'From URL',
			'Modify PDF',
			'Search PDFs'
		]) {
			await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
		}

		await page.getByRole('button', { name: 'From URL', exact: true }).click();
		await expect(page.getByPlaceholder(/Paste PDF URL/)).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();

		// Back to the welcome screen once the list is empty
		await recents(page).getByRole('button', { name: 'Clear' }).click();
		await expect(page.getByRole('button', { name: 'Choose file' })).toBeVisible();
	});

	test('removes one file, or clears them all', async ({ page }) => {
		await fakeDesktopApp(page, [seedEntry(WORK, 7), seedEntry(SCHOOL, 30)]);
		await page.goto('/');

		const section = recents(page);
		await section.getByRole('listitem').first().hover();
		await section
			.getByRole('button', { name: 'Remove Quarterly-Report.pdf from Recent files' })
			.click();
		await expect(section.getByRole('listitem')).toHaveCount(1);

		await section.getByRole('button', { name: 'Clear' }).click();
		await expect(section).toHaveCount(0);
		await page.reload();
		await expect(recents(page)).toHaveCount(0);
	});

	test('a full list scrolls on a small window', async ({ page }) => {
		const seed = Array.from({ length: 12 }, (_, i) =>
			seedEntry(`/Users/me/Archive/Scan ${i + 1}.pdf`, i * 60)
		);
		await fakeDesktopApp(page, seed);
		await page.setViewportSize({ width: 1280, height: 720 });
		await page.goto('/');

		const last = recents(page).getByRole('listitem').last();
		await expect(last).not.toBeInViewport({ ratio: 1 });
		await page.mouse.move(640, 360);
		await page.mouse.wheel(0, 2000);
		await expect(last).toBeInViewport({ ratio: 1 });
	});
});
