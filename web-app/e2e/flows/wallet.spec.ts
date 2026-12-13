import { expect, test } from '@playwright/test';
import {
  createPlanViaAdminApi,
  createVerifiedEmployerViaApi,
  deactivatePlanViaAdminApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { DEMO_ACCOUNTS, uniquePrefix } from '../helpers/env';

// Requires the API to run with PAYMENTS_MODE=mock.
test.describe('Flow: employer balance', () => {
  test('employer tops up, buys a plan from the balance, and an admin credits the account', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const prefix = uniquePrefix('wallet');
    let employerId = '';
    let planId = '';
    try {
      const plan = await createPlanViaAdminApi(prefix); // 1.000 ₫ for 5 posts
      planId = plan.id;
      const employer = await createVerifiedEmployerViaApi(prefix);
      employerId = employer.id;

      const employerContext = await browser.newContext();
      const page = await employerContext.newPage();
      await loginViaUi(page, employer.email, employer.password);
      await page.goto('/wallet', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { level: 1, name: 'Số dư tài khoản' })).toBeVisible();
      await expect(page.getByTestId('wallet-balance')).toHaveText(/^0\s*₫$/);
      await page.getByRole('button', { name: /^50\.000\s*₫$/ }).click();
      await page.getByRole('button', { name: /^Nạp 50\.000/ }).click();

      await expect(page).toHaveURL(/\/checkout\//);
      await expect(page.getByText('SỐ DƯ / NẠP TIỀN')).toBeVisible();
      await page.getByRole('button', { name: 'Thanh toán thành công' }).click();
      await expect(page.locator('.ant-result-title')).toHaveText('Nạp tiền thành công');

      await page.goto('/pricing', { waitUntil: 'networkidle' });
      await expect(page.locator('.pricing-balance')).toContainText('50.000');
      const card = page.locator('.pricing-card', { hasText: plan.name });
      await card.getByRole('button', { name: /Mua bằng số dư/ }).click();
      await page.getByRole('button', { name: 'Mua ngay' }).click();
      await expect(page.getByText(`Đã kích hoạt ${plan.name}`)).toBeVisible();
      await expect(page.locator('.pricing-balance')).toContainText('49.000');
      await expect(card.getByText('Đang dùng')).toBeVisible();

      await page.goto('/wallet', { waitUntil: 'networkidle' });
      await expect(page.getByTestId('wallet-balance')).toHaveText(/^49\.000\s*₫$/);
      await expect(page.locator('.wallet-history li')).toHaveCount(2);
      await page.goto('/payments', { waitUntil: 'networkidle' });
      await expect(page.getByText(/Trả bằng số dư/)).toBeVisible();
      await employerContext.close();

      const adminContext = await browser.newContext();
      const admin = await adminContext.newPage();
      await loginViaUi(admin, DEMO_ACCOUNTS.ADMIN.identifier, DEMO_ACCOUNTS.ADMIN.password);
      await admin.goto('/admin/wallets', { waitUntil: 'networkidle' });
      await admin.getByLabel('Tìm doanh nghiệp').fill(employer.email);
      await admin.getByLabel('Tìm doanh nghiệp').press('Enter');
      const row = admin.locator('.ant-table-row', { hasText: employer.email });
      await expect(row).toHaveCount(1);
      await row.getByRole('button', { name: 'Cộng / trừ tiền' }).click();
      const dialog = admin.getByRole('dialog');
      await dialog.getByLabel('Số tiền').fill('20000');
      await dialog.getByLabel('Lý do').fill('Khuyến mãi khai trương');
      await dialog.getByRole('button', { name: 'Cộng tiền' }).last().click();
      await expect(admin.getByText(/Số dư mới 69\.000/)).toBeVisible();
      await row.getByRole('button', { name: 'Lịch sử' }).click();
      await expect(admin.locator('.ant-drawer').getByText(/Khuyến mãi khai trương/)).toBeVisible();

      await admin.goto('/admin/revenue', { waitUntil: 'networkidle' });
      await expect(admin.getByRole('heading', { level: 1, name: 'Doanh thu' })).toBeVisible();
      await expect(admin.getByTestId('revenue-outstanding')).not.toHaveText(/^0\s*₫$/);
      await adminContext.close();
    } finally {
      if (employerId) await softDeleteUserViaApi(employerId);
      if (planId) await deactivatePlanViaAdminApi(planId);
    }
  });
});
