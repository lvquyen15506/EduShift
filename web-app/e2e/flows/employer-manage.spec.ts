import { expect, test } from '@playwright/test';
import {
  apiLogin,
  closeShiftViaApi,
  createShiftViaApi,
  createStudentViaApi,
  createUnverifiedEmployerViaApi,
  createVerifiedEmployerViaApi,
  softDeleteUserViaApi,
  verifyEmployerViaAdminApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';
import { createShiftViaUi, stubExternalGeocoding } from '../helpers/shifts';

const PASSWORD = 'EduShift123!';

async function authedJson(token: string, method: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`${E2E_API_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
  return res;
}

test.describe('Flow: employer manages shifts and account', () => {
  test('employer waiting for approval is told before filling the form', async ({ page }) => {
    test.setTimeout(60_000);
    const employer = await createUnverifiedEmployerViaApi(uniquePrefix('wait'));
    try {
      await loginViaUi(page, employer.email, employer.password);
      await page.goto('/dashboard', { waitUntil: 'networkidle' });
      await expect(page.getByText('Tài khoản đang chờ duyệt')).toBeVisible();
      await page.goto('/shifts/new', { waitUntil: 'networkidle' });
      await expect(page.getByText('Tài khoản đang chờ duyệt')).toBeVisible();
      const submit = page.getByRole('button', { name: 'Đăng ca & tìm ứng viên' });
      await expect(submit).toBeDisabled();

      await verifyEmployerViaAdminApi(employer.id);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(submit).toBeEnabled();
      await expect(page.getByText('Tài khoản đang chờ duyệt')).toHaveCount(0);
    } finally {
      await softDeleteUserViaApi(employer.id);
    }
  });

  test('employer closes a full shift and reopens it', async ({ page }) => {
    test.setTimeout(90_000);
    const prefix = uniquePrefix('full');
    const employer = await createVerifiedEmployerViaApi(prefix);
    const student = await createStudentViaApi(prefix + 's');
    try {
      const shiftId = await createShiftViaApi(employer.token, prefix);
      const { access_token: token } = await apiLogin(student.email, PASSWORD);
      const applied = await authedJson(token, 'POST', '/api/applications', { shift_id: shiftId });
      const { application_id: id } = (await applied.json()) as { application_id: string };
      await authedJson(employer.token, 'PATCH', `/api/applications/${id}/accept`);

      await loginViaUi(page, employer.email, employer.password);
      await page.goto('/shifts', { waitUntil: 'networkidle' });
      const row = page.locator('.table-row', { hasText: prefix });
      await expect(row).toContainText('Đã đủ người');
      await row.getByRole('button', { name: 'Đóng tuyển' }).click();
      const confirm = page.getByRole('dialog');
      await expect(confirm).toContainText('Ai đã nhận ca vẫn giữ ca');
      await confirm.getByRole('button', { name: 'Giữ nguyên' }).click();
      await expect(row).toContainText('Đã đủ người');
      await row.getByRole('button', { name: 'Đóng tuyển' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Đóng tuyển' }).click();
      await expect(page.getByText('Sinh viên đã nhận vẫn giữ ca.')).toBeVisible();
      await expect(row).toContainText('Đã đóng tuyển');
      await page.goto('/dashboard', { waitUntil: 'networkidle' });
      await expect(page.locator('.dashboard-row', { hasText: prefix }).first()).toContainText(
        'Đã đóng tuyển',
      );
      await page.goto('/shifts', { waitUntil: 'networkidle' });
      await row.getByRole('button', { name: 'Mở lại' }).click();
      await expect(row).toContainText('Đã đủ người');
    } finally {
      await softDeleteUserViaApi(employer.id);
      await softDeleteUserViaApi(student.id);
    }
  });

  test('employer edits a shift and the times round-trip in Vietnam time', async ({ page }) => {
    test.setTimeout(90_000);
    await stubExternalGeocoding(page);
    const prefix = uniquePrefix('edit');
    const employer = await createVerifiedEmployerViaApi(prefix);
    let shiftId = '';
    try {
      await loginViaUi(page, employer.email, employer.password);
      shiftId = await createShiftViaUi(page, { title: `${prefix}-old`, start: '14:00', end: '18:00' });

      await page.goto('/shifts', { waitUntil: 'networkidle' });
      await page
        .locator('.table-row', { hasText: `${prefix}-old` })
        .getByRole('link', { name: 'Chỉnh sửa' })
        .click();
      await expect(page).toHaveURL(new RegExp(`/shifts/${shiftId}/edit`));
      await expect(page.getByRole('heading', { name: 'Chỉnh sửa ca làm việc', level: 1 })).toBeVisible();
      await expect(page.locator('input[name="start"]')).toHaveValue('14:00');
      await expect(page.locator('input[name="end"]')).toHaveValue('18:00');

      await page.locator('input[name="title"]').fill(`${prefix}-new`);
      await page.locator('input[name="end"]').fill('19:30');
      await page.getByRole('button', { name: 'Lưu thay đổi' }).click();

      await expect(page).toHaveURL(/\/shifts$/);
      const row = page.locator('.table-row', { hasText: `${prefix}-new` });
      await expect(row).toBeVisible();
      await expect(row).toContainText('19:30');

      await page.goto(`/shifts/${shiftId}/edit`, { waitUntil: 'networkidle' });
      await expect(page.locator('input[name="start"]')).toHaveValue('14:00');
      await expect(page.locator('input[name="end"]')).toHaveValue('19:30');
    } finally {
      if (shiftId) await closeShiftViaApi(employer.token, shiftId);
      await softDeleteUserViaApi(employer.id);
    }
  });

  test('employer approves a leave request', async ({ page }) => {
    test.setTimeout(90_000);
    await stubExternalGeocoding(page);
    const prefix = uniquePrefix('leave');
    const employer = await createVerifiedEmployerViaApi(prefix);
    const student = await createStudentViaApi(`${prefix}-sv`);
    let shiftId = '';
    try {
      await loginViaUi(page, employer.email, employer.password);
      shiftId = await createShiftViaUi(page, { title: `${prefix}-shift` });

      const studentToken = (await apiLogin(student.email, PASSWORD)).access_token;
      const applied = await authedJson(studentToken, 'POST', '/api/applications', { shift_id: shiftId });
      const { application_id: applicationId } = (await applied.json()) as { application_id: string };
      await authedJson(employer.token, 'PATCH', `/api/applications/${applicationId}/accept`);
      await authedJson(studentToken, 'POST', `/api/applications/${applicationId}/leave-request`, {
        reason: 'Em bị ốm đột xuất',
      });

      await page.goto(`/candidates?shift_id=${shiftId}`, { waitUntil: 'networkidle' });
      const row = page.locator('.application-row', { hasText: 'Đang xin nghỉ' });
      await expect(row).toContainText('Em bị ốm đột xuất');
      await row.getByRole('button', { name: 'Duyệt nghỉ' }).click();
      await expect(page.locator('.application-row', { hasText: 'Đã huỷ' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Duyệt nghỉ' })).toHaveCount(0);
    } finally {
      if (shiftId) await closeShiftViaApi(employer.token, shiftId);
      await softDeleteUserViaApi(student.id);
      await softDeleteUserViaApi(employer.id);
    }
  });

  test('user changes password, stays signed in and signs in with the new one', async ({ page, browser }) => {
    test.setTimeout(90_000);
    const prefix = uniquePrefix('pwd');
    const student = await createStudentViaApi(prefix);
    const newPassword = 'MatKhauMoi2026';
    try {
      await loginViaUi(page, student.email, PASSWORD);
      await page.goto('/profile', { waitUntil: 'networkidle' });
      await page.getByRole('tab', { name: 'Bảo mật' }).click();

      await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill('SaiMatKhau123');
      await page.getByLabel('Mật khẩu mới', { exact: true }).fill(newPassword);
      await page.getByLabel('Nhập lại mật khẩu mới', { exact: true }).fill(newPassword);
      await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
      await expect(page.locator('#current-password-note')).toBeVisible();
      await expect(page).toHaveURL(/\/profile/);

      await page.getByLabel('Mật khẩu hiện tại', { exact: true }).fill(PASSWORD);
      await page.getByRole('button', { name: 'Đổi mật khẩu' }).click();
      await expect(page.getByText('Các thiết bị khác đã bị đăng xuất')).toBeVisible();

      // This device is still signed in.
      await page.reload({ waitUntil: 'networkidle' });
      await expect(page).toHaveURL(/\/profile/);

      const other = await browser.newContext();
      try {
        await loginViaUi(await other.newPage(), student.email, newPassword);
      } finally {
        await other.close();
      }
      await expect(apiLogin(student.email, PASSWORD)).rejects.toThrow();
    } finally {
      await softDeleteUserViaApi(student.id);
    }
  });
});
