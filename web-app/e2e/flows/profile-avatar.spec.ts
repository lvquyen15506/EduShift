import { expect, test } from '@playwright/test';

import { newRoleContext } from '../helpers/auth';
import { attachErrorListeners } from '../helpers/guards';

// 1x1 magenta PNG; the API normalises it to a 256x256 WebP file.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('Flow: Profile avatar', () => {
  test('student uploads an avatar that is served as a file, then removes it', async ({ browser }) => {
    const context = await newRoleContext(browser, 'STUDENT');
    const page = await context.newPage();
    const collector = attachErrorListeners(page);
    try {
      await page.goto('/profile', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Hồ sơ cá nhân', level: 1 })).toBeVisible();

      await page
        .locator('input[type="file"]')
        .setInputFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: PNG_1X1 });
      await expect(page.getByText('Ảnh đại diện đã được cập nhật.')).toBeVisible();

      const avatar = page.locator('.profile-avatar img');
      await expect(avatar).toHaveAttribute('src', /\/api\/media\/users\/.+\.webp$/);
      await expect
        .poll(() => avatar.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
        .toBe(256);

      const stored = await page.evaluate(() => window.localStorage.getItem('user') || '');
      expect(stored).not.toContain('base64');

      await page.getByRole('button', { name: /Xóa ảnh/i }).click();
      await expect(page.getByText('Đã xóa ảnh đại diện.')).toBeVisible();
      await expect(page.locator('.profile-avatar img')).toHaveCount(0);

      collector.assertNoErrors('profile avatar');
    } finally {
      await context.close();
    }
  });
});
