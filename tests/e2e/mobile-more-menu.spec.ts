import { expect, test } from '@playwright/test';

/**
 * On narrow phones the top toolbar used to push the More options (⋯) button
 * off-screen, and the menu itself was taller than the viewport with no way to
 * scroll to its last items.
 */
test.describe('Mobile More options menu', () => {
	for (const width of [320, 375]) {
		test(`is reachable and scrolls to its last item at ${width}px`, async ({ page, isMobile }) => {
			await page.setViewportSize({ width, height: 568 });
			await page.goto('/');

			const more = page.getByRole('button', { name: 'More options' });
			await expect(more).toBeInViewport({ ratio: 1 });
			await more.click();

			const menuPanel = page.locator('.toolbar-top .overflow-y-auto').first();
			const lastItem = menuPanel.getByText('Made by Rudi K');
			await expect(lastItem).not.toBeInViewport();

			if (isMobile) {
				// Playwright has no mouse wheel in mobile WebKit; this still needs a scrollable menu
				await lastItem.scrollIntoViewIfNeeded();
			} else {
				const box = await menuPanel.boundingBox();
				if (!box) throw new Error('More options menu is not rendered');
				await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
				await page.mouse.wheel(0, 2000);
			}

			await expect(lastItem).toBeInViewport();
		});
	}
});
