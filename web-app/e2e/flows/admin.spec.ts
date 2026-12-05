import { expect, test } from '@playwright/test';
import { newRoleContext } from '../helpers/auth';
import { attachErrorListeners } from '../helpers/guards';

test.describe('Flow: Admin users & plans', () => {
  test('admin users page search and role filter work cleanly', async ({ browser }) => {
    const context = await newRoleContext(browser, 'ADMIN');
    const page = await context.newPage();
    const collector = attachErrorListeners(page);

    try {
      await page.goto('/admin/users', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Tài khoản hệ thống', level: 1 })).toBeVisible();
      await expect(page.locator('.ant-table-tbody tr.ant-table-row').first()).toBeVisible();

      // Search by username
      const searchInput = page.getByLabel('Tìm theo username hoặc email');
      await searchInput.fill('greencoffee');
      await searchInput.press('Enter');

      await expect(page.locator('.ant-table-tbody')).toContainText('greencoffee');
      await expect(page.locator('.ant-table-tbody')).not.toContainText('sv001');

      // Filter by role STUDENT while searching sv001
      await searchInput.fill('sv001');
      await page.getByLabel('Lọc theo vai trò').click();
      await page.locator('.ant-select-item-option', { hasText: 'Sinh viên' }).click();
      await page.getByRole('button', { name: 'Lọc', exact: true }).click();

      await expect(page.locator('.ant-table-tbody')).toContainText('sv001');
      await expect(page.locator('.ant-table-tbody')).not.toContainText('greencoffee');

      // Switching role filter to EMPLOYER excludes student sv001
      await page.getByLabel('Lọc theo vai trò').click();
      await page.locator('.ant-select-item-option', { hasText: 'Doanh nghiệp' }).click();
      await page.getByRole('button', { name: 'Lọc', exact: true }).click();

      await expect(page.locator('.ant-table-tbody')).not.toContainText('sv001');
      await expect(page.getByText('Không có tài khoản phù hợp')).toBeVisible();

      collector.assertNoErrors('admin users search/filter');
    } finally {
      await context.close();
    }
  });

  test('admin plans page lists plans', async ({ browser }) => {
    const context = await newRoleContext(browser, 'ADMIN');
    const page = await context.newPage();
    const collector = attachErrorListeners(page);

    try {
      await page.goto('/admin/plans', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Gói đăng ca', level: 1 })).toBeVisible();

      const freeRow = page.locator('.ant-table-tbody tr', { hasText: 'FREE' });
      await expect(freeRow).toBeVisible();
      await expect(freeRow).toContainText('Miễn phí');
      await expect(freeRow).toContainText('Đang bán');

      let createPlanCalled = false;
      await page.route('**/api/admin/plans', async (route) => {
        if (route.request().method() === 'POST') {
          createPlanCalled = true;
          await route.abort();
          return;
        }
        await route.continue();
      });

      await page.getByRole('button', { name: 'Thêm gói' }).click();
      const modal = page.locator('.ant-modal');
      await expect(modal).toBeVisible();

      await modal.getByLabel('Mã gói').fill('TEST_NEG');
      await modal.getByLabel('Tên gói').fill('Gói âm');
      await modal.getByLabel('Giá VNĐ').fill('-1000');
      await modal.getByLabel('Lượt đăng ca').fill('-1');
      await modal.getByLabel('Thời hạn (ngày)').fill('-5');
      await modal.locator('.ant-modal-footer .ant-btn-primary').click();

      await expect(modal.locator('.ant-form-item-explain-error')).toHaveCount(3);
      expect(createPlanCalled, 'Create plan API should not be called for invalid values').toBe(false);

      collector.assertNoErrors('admin plans list');
    } finally {
      await context.close();
    }
  });
});
