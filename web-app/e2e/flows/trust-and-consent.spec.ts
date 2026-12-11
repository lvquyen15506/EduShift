import { expect, test } from '@playwright/test';

import {
  adminLogin,
  apiLogin,
  createShiftViaApi,
  createUnverifiedEmployerViaApi,
  findUserIdByEmailViaAdminApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi, newRoleContext } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';

test.describe('Flow: Trust and consent', () => {
  test('an employer registers with a real tax code, a mistyped one never reaches the API', async ({
    page,
  }) => {
    let sent: { tax_code?: string } | null = null;
    await page.route('**/api/auth/register', async (route) => {
      sent = route.request().postDataJSON() as { tax_code?: string };
      await route.fulfill({ status: 202, json: { message: 'ok' } });
    });
    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Doanh nghiệp' }).click();
    await page.locator('#register-name').fill('Quán thử nghiệm');
    await page.locator('#register-email').fill('tax-code@example.com');
    await page.locator('#register-password').fill('EduShift123!');
    await page.locator('#register-consent').check();

    await page.locator('#register-tax-code').fill('0300588568');
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Mã số thuế không hợp lệ' })).toBeVisible();
    expect(sent).toBeNull();

    await page.locator('#register-tax-code').fill('0300588569');
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();
    await expect(page.getByRole('heading', { name: 'Xác nhận email' })).toBeVisible();
    expect(sent).toMatchObject({ role: 'EMPLOYER', tax_code: '0300588569' });
  });

  test('an employer without a tax code adds it in the profile before an admin can approve', async ({
    page,
    browser,
  }) => {
    const employer = await createUnverifiedEmployerViaApi(uniquePrefix('tax'), 'EduShift123!', null);
    const adminContext = await newRoleContext(browser, 'ADMIN');
    try {
      const adminPage = await adminContext.newPage();
      await adminPage.goto('/admin/users', { waitUntil: 'domcontentloaded' });
      const search = adminPage.getByLabel('Tìm theo username hoặc email');
      await search.fill(employer.email);
      await search.press('Enter');
      const row = adminPage.locator('.ant-table-tbody tr', { hasText: employer.email });
      await expect(row.getByText('Chưa có')).toBeVisible();
      await expect(row.getByRole('button', { name: 'Duyệt' })).toBeDisabled();

      await loginViaUi(page, employer.email, employer.password);
      await page.getByRole('link', { name: 'mã số thuế trong hồ sơ' }).click();
      await page.getByLabel('Mã số thuế').fill('0300588569');
      await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
      await expect(page.getByText('Thông tin cá nhân đã được lưu.')).toBeVisible();

      await search.press('Enter');
      await expect(row.getByText('0300588569')).toBeVisible();
      await row.getByRole('button', { name: 'Duyệt' }).click();
      await expect(row.getByRole('button', { name: 'Thu hồi duyệt' })).toBeVisible();
    } finally {
      await adminContext.close();
      const admin = await adminLogin();
      await fetch(`${E2E_API_URL}/api/admin/users/${employer.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${admin.access_token}` },
      });
    }
  });

  test('the school password is sent only after the student agrees to share it', async ({ browser }) => {
    const context = await newRoleContext(browser, 'STUDENT');
    try {
      const page = await context.newPage();
      let calls = 0;
      await page.route('**/api/schedules/sync-school', async (route) => {
        calls += 1;
        await route.fulfill({ json: { synced: 3 } });
      });
      await page.goto('/student/schedule', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Đồng bộ lịch trường' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Mật khẩu được gửi cho bên thứ ba')).toBeVisible();
      await dialog.getByPlaceholder('Mã sinh viên').fill('sv-test');
      await dialog.getByPlaceholder('Mật khẩu').fill('not-a-real-password');
      const submit = dialog.getByRole('button', { name: 'Đồng bộ ngay' });
      await expect(submit).toBeDisabled();
      await dialog.getByPlaceholder('Mật khẩu').press('Enter');
      expect(calls).toBe(0);

      await dialog.getByRole('checkbox').check();
      await submit.click();
      await expect(page.getByText('Đã đồng bộ 3 buổi học')).toBeVisible();
      expect(calls).toBe(1);
    } finally {
      await context.close();
    }
  });

  test('an admin creates a simulated employer and students always see the label', async ({ browser }) => {
    const prefix = uniquePrefix('sim');
    const email = `${prefix}@example.com`.toLowerCase();
    const label = `[Mô phỏng] Quán ${prefix}`;
    const adminContext = await newRoleContext(browser, 'ADMIN');
    const studentContext = await newRoleContext(browser, 'STUDENT');
    try {
      const admin = await adminContext.newPage();
      await admin.goto('/admin/users', { waitUntil: 'domcontentloaded' });
      await admin.getByRole('button', { name: 'Thêm tài khoản' }).click();
      const dialog = admin.getByRole('dialog');
      await dialog.getByLabel('Tên hiển thị').fill(`Quán ${prefix}`);
      await dialog.getByLabel('Username').fill(prefix);
      await dialog.getByLabel('Email').fill(email);
      await dialog.getByLabel('Mật khẩu ban đầu').fill('EduShift123!');
      await expect(dialog.getByLabel('Doanh nghiệp mô phỏng')).toHaveCount(0);
      await dialog.getByLabel('Vai trò').click();
      await admin.locator('.ant-select-item-option', { hasText: 'Doanh nghiệp' }).last().click();
      await expect(dialog.getByLabel('Mã số thuế')).toBeVisible();
      await dialog.getByLabel('Doanh nghiệp mô phỏng').click();
      await expect(dialog.getByLabel('Mã số thuế')).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Đồng ý' }).click();
      const row = admin.locator('.ant-table-tbody tr', { hasText: email });
      await expect(row.getByText('Mô phỏng', { exact: true })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Thu hồi duyệt' })).toBeVisible();

      const employer = await apiLogin(email, 'EduShift123!');
      const shiftId = await createShiftViaApi(employer.access_token, `Ca ${prefix}`);
      const student = await studentContext.newPage();
      await student.goto(`/student/shifts/${shiftId}`, { waitUntil: 'domcontentloaded' });
      await expect(student.getByText(label, { exact: true })).toBeVisible();
      await expect(student.getByText('không trả lương')).toBeVisible();
      await student.getByRole('link', { name: 'Xem hồ sơ doanh nghiệp' }).click();
      await expect(student.getByRole('heading', { name: label, level: 1 })).toBeVisible();
      await expect(student.getByText('Doanh nghiệp đã xác minh')).toHaveCount(0);
      await expect(student.getByText('không trả lương')).toBeVisible();
    } finally {
      await adminContext.close();
      await studentContext.close();
      const id = await findUserIdByEmailViaAdminApi(email);
      if (id) await softDeleteUserViaApi(id);
    }
  });
});
