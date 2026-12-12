import { expect, test } from '@playwright/test';
import { newRoleContext } from '../helpers/auth';

test.describe('Flow: dashboard charts', () => {
  test('admin sees growth and the hiring funnel, real data by default', async ({ browser }) => {
    const context = await newRoleContext(browser, 'ADMIN');
    try {
      const page = await context.newPage();
      await page.goto('/admin', { waitUntil: 'networkidle' });
      const charts = page.getByRole('region', { name: 'Biểu đồ nền tảng' });
      await expect(charts.getByText('Tăng trưởng mỗi tuần, 8 tuần')).toBeVisible();
      await expect(charts.getByText('Hiệu quả ghép ca, 8 tuần')).toBeVisible();
      // Never "đã loại 0": with no demo businesses the line says so plainly.
      await expect(
        page.getByText(/Chỉ số liệu thật \(đã loại [1-9]|Chưa có doanh nghiệp mô phỏng/),
      ).toBeVisible();
      await expect(page.getByText(/đã loại 0 /)).toHaveCount(0);
      // A step with nothing in it draws no bar at all, not a sliver.
      const rows = charts.locator('.funnel li');
      for (let index = 0; index < (await rows.count()); index += 1) {
        const row = rows.nth(index);
        if ((await row.locator('.funnel-value b').innerText()) === '0') {
          expect((await row.locator('.funnel-bar').boundingBox())?.width ?? 0).toBe(0);
        }
      }
      const reply = page.waitForResponse((response) => response.url().includes('include_simulated=true'));
      await page.getByRole('switch').click();
      await reply;
      await expect(page.getByText('Đang tính cả ca và doanh nghiệp mô phỏng')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('employer sees seats filled and the funnel', async ({ browser }) => {
    const context = await newRoleContext(browser, 'EMPLOYER');
    try {
      const page = await context.newPage();
      await page.goto('/dashboard', { waitUntil: 'networkidle' });
      const charts = page.getByRole('region', { name: 'Biểu đồ tuyển dụng' });
      await expect(charts.getByText('Chỗ cần tuyển và chỗ đã có người, 8 tuần')).toBeVisible();
      await expect(charts.getByText('Từ đơn đến ca hoàn thành, 8 tuần')).toBeVisible();
      // The old 7-day bars (counted by UTC day) were replaced by the weekly charts.
      await expect(page.getByText('Đơn ứng tuyển 7 ngày')).toHaveCount(0);
      await expect(page.getByText('Lịch ca sắp tới')).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
