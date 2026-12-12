import { expect, test } from '@playwright/test';

import { newRoleContext } from '../helpers/auth';
import { futureDateString, stubExternalGeocoding } from '../helpers/shifts';

test.describe('Flow: Employer posting screen', () => {
  test('asks when and how much first, and previews the shift as students will see it', async ({
    browser,
  }) => {
    const context = await newRoleContext(browser, 'EMPLOYER');
    try {
      const page = await context.newPage();
      await stubExternalGeocoding(page);
      await page.goto('/shifts/new', { waitUntil: 'networkidle' });
      const headings = await page.locator('.form-section h2').allInnerTexts();
      expect(headings).toEqual(['Cần người làm gì, khi nào', 'Làm ở đâu, làm gì']);

      const preview = page.getByRole('complementary', { name: 'Xem trước tin tuyển' });
      await expect(preview).toContainText('Tên vị trí');
      await page.locator('input[name="title"]').fill('Phục vụ buổi tối');
      await page.locator('input[name="hourly_rate"]').fill('27000');
      await page.locator('input[name="required_workers"]').fill('3');
      await page.locator('input[name="date"]').fill(futureDateString(4));
      await page.locator('input[name="start"]').fill('18:00');
      await page.locator('input[name="end"]').fill('22:00');
      await page.locator('input[name="required_skills"]').fill('giao tiếp, pha chế');
      await expect(preview).toContainText('Phục vụ buổi tối');
      await expect(preview).toContainText('27.000 ₫/giờ');
      await expect(preview).toContainText('Cần 3 người');
      await expect(preview).toContainText('18:00–22:00');
      await expect(preview.getByText('pha chế')).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
