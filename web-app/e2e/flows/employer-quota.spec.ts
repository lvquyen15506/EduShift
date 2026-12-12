import { expect, test } from '@playwright/test';
import {
  apiLogin,
  closeShiftViaApi,
  createUnverifiedEmployerViaApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi, newRoleContext } from '../helpers/auth';
import { uniquePrefix } from '../helpers/env';
import { createShiftViaUi, futureDateString, stubExternalGeocoding } from '../helpers/shifts';

test.describe('Flow: Employer Free plan quota', () => {
  test('new e2e employer verified by admin creates 5 shifts, 6th is blocked and points to pricing', async ({
    browser,
    page,
  }) => {
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await stubExternalGeocoding(page);

    const prefix = uniquePrefix('quota-emp');
    const createdShiftIds: string[] = [];
    let employerId = '';
    let employerToken = '';

    try {
      // 1. Provision an unverified e2e employer via admin API
      const employer = await createUnverifiedEmployerViaApi(prefix);
      employerId = employer.id;

      // 2. Admin verifies the new employer via the /admin/users UI
      const adminContext = await newRoleContext(browser, 'ADMIN');
      const adminPage = await adminContext.newPage();
      try {
        await adminPage.goto('/admin/users', { waitUntil: 'domcontentloaded' });
        await expect(adminPage.getByRole('heading', { name: 'Tài khoản hệ thống', level: 1 })).toBeVisible();
        const searchInput = adminPage.getByLabel('Tìm theo username hoặc email');
        await searchInput.fill(employer.email);
        await searchInput.press('Enter');

        const userRow = adminPage.locator('.ant-table-tbody tr', { hasText: employer.email });
        await expect(userRow).toBeVisible();
        await userRow.getByRole('button', { name: 'Duyệt' }).click();
        await expect(userRow.getByRole('button', { name: 'Thu hồi duyệt' })).toBeVisible();
      } finally {
        await adminContext.close();
      }

      employerToken = (await apiLogin(employer.email, employer.password)).access_token;

      // 3. Employer logs in via UI
      await loginViaUi(page, employer.email, employer.password);
      await expect(page).toHaveURL(/\/dashboard/);

      // 4. Employer creates 5 shifts under the Free quota
      const shiftDate = futureDateString(5);
      for (let i = 1; i <= 5; i += 1) {
        const shiftId = await createShiftViaUi(page, {
          title: `${prefix}-shift-${i}`,
          location: 'Cầu Giấy, Hà Nội',
          date: shiftDate,
          hourlyRate: 50000,
          start: '09:00',
          end: '12:00',
        });
        createdShiftIds.push(shiftId);
      }

      // 5. With no posts left, the main buttons lead to buying more instead of to a refusal
      for (const path of ['/dashboard', '/shifts']) {
        await page.goto(path, { waitUntil: 'networkidle' });
        await expect(page.getByRole('link', { name: 'Đăng ca mới' })).toHaveCount(0);
        await expect(
          page.locator('.role-heading, .role-hero').getByRole('link', { name: 'Mua thêm lượt' }),
        ).toHaveAttribute('href', '/pricing');
      }
      await page.goto('/dashboard', { waitUntil: 'networkidle' });
      await expect(page.getByText('Bạn đã dùng hết lượt đăng ca')).toBeVisible();

      // 6. Attempting the 6th shift is blocked and shows a link pointing to /pricing
      await page.goto('/shifts/new', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: 'Đăng ca làm việc', level: 1 })).toBeVisible();

      await page.locator('input[name="title"]').fill(`${prefix}-shift-6`);
      await page.locator('textarea[name="description"]').fill('Quota exceeded shift');
      await page.locator('input[name="location"]').fill('Cầu Giấy, Hà Nội');
      await page.locator('input[name="date"]').fill(shiftDate);
      await page.locator('input[name="hourly_rate"]').fill('50000');
      await page.locator('input[name="start"]').fill('09:00');
      await page.locator('input[name="end"]').fill('12:00');
      await page.getByRole('button', { name: /Đăng ca & tìm ứng viên/i }).click();

      const errorAlert = page.locator('.ant-alert-error');
      await expect(errorAlert).toBeVisible();
      await expect(errorAlert).toContainText('Bạn đã dùng hết lượt đăng ca của gói hiện tại');
      const pricingLink = errorAlert.getByRole('link', { name: /Xem gói đăng ca/i });
      await expect(pricingLink).toHaveAttribute('href', '/pricing');

      await pricingLink.click();
      await expect(page).toHaveURL(/\/pricing$/);
      await expect(page.getByRole('heading', { name: 'Bảng giá đăng ca', level: 1 })).toBeVisible();

      expect(pageErrors, 'Unexpected uncaught page errors').toEqual([]);
    } finally {
      if (employerToken) {
        for (const shiftId of createdShiftIds) {
          await closeShiftViaApi(employerToken, shiftId);
        }
      }
      if (employerId) {
        await softDeleteUserViaApi(employerId);
      }
    }
  });
});
