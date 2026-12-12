import { expect, test } from '@playwright/test';
import {
  apiLogin,
  createShiftViaApi,
  createStudentViaApi,
  createUnverifiedEmployerViaApi,
  createVerifiedEmployerViaApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi, newRoleContext } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';

const PASSWORD = 'EduShift123!';

async function post(token: string, path: string, body: object) {
  const response = await fetch(E2E_API_URL + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response.json();
}

test.describe('Flow: student and admin screens', () => {
  test('shift cards show the fit, ranked by it, and My shifts opens the tab that has something', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const prefix = uniquePrefix('fit');
    const employer = await createVerifiedEmployerViaApi(prefix);
    const student = await createStudentViaApi(prefix + 's');
    try {
      const { access_token: token } = await apiLogin(student.email, PASSWORD);
      const start = new Date(Date.now() + 6 * 24 * 3600 * 1000);
      const end = new Date(start.getTime() + 3 * 3600 * 1000);
      // A class at the same time as the first shift: it must be marked, and ranked last.
      await post(token, '/api/schedules', {
        title: 'Lớp học',
        type: 'STUDY',
        start_time: start.toISOString(),
        end_time: end.toISOString(),
      });
      await createShiftViaApi(employer.token, prefix + ' trung-lich', { start, end });
      const free = await createShiftViaApi(employer.token, prefix + ' hop-lich', {
        start: new Date(start.getTime() + 24 * 3600 * 1000),
        end: new Date(end.getTime() + 24 * 3600 * 1000),
      });

      await loginViaUi(page, student.email, PASSWORD);
      await page.goto('/student/shifts?q=' + encodeURIComponent(prefix), { waitUntil: 'networkidle' });
      await expect(page.locator('.filter-field', { has: page.locator('#shift-sort') })).toContainText(
        'Hợp lịch nhất',
      );
      const cards = page.locator('.student-job-card');
      await expect(cards).toHaveCount(2);
      await expect(cards.nth(0)).toContainText('hop-lich');
      await expect(cards.nth(0).locator('.fit-badge')).toContainText('% phù hợp');
      await expect(cards.nth(1)).toContainText('trung-lich');
      await expect(cards.nth(1).locator('.fit-badge')).toHaveText('Trùng lịch học');

      await post(token, '/api/applications', { shift_id: free });
      await page.goto('/student/applications', { waitUntil: 'networkidle' });
      await expect(page.getByRole('tab', { name: /Đang chờ \(1\)/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.getByText(prefix + ' hop-lich')).toBeVisible();
    } finally {
      await softDeleteUserViaApi(employer.id);
      await softDeleteUserViaApi(student.id);
    }
  });

  test('admin goes from the pending card to the businesses waiting, and delete sits behind a menu and a confirmation', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const prefix = uniquePrefix('wait');
    const employer = await createUnverifiedEmployerViaApi(prefix);
    const context = await newRoleContext(browser, 'ADMIN');
    try {
      const page = await context.newPage();
      await page.goto('/admin', { waitUntil: 'networkidle' });
      await expect(page.getByText('Việc cần làm')).toBeVisible();
      await page.locator('.metric-link', { hasText: 'Chờ duyệt' }).click();
      await expect(page).toHaveURL(/approval=pending/);
      // Wide screen: the table, not the phone cards.
      await expect(page.locator('.admin-user-cards')).toBeHidden();
      const rows = page.locator('.admin-user-table .ant-table-tbody tr.ant-table-row');
      await expect(rows.filter({ hasText: employer.email })).toHaveCount(1);
      await expect(rows.filter({ hasText: 'greencoffee' })).toHaveCount(0);
      await expect(page.locator('.admin-user-table')).not.toContainText('EMPLOYER');

      const row = rows.filter({ hasText: employer.email });
      await expect(row.getByRole('button', { name: 'Xóa', exact: true })).toHaveCount(0);
      await row.getByRole('button', { name: /Thao tác khác/ }).click();
      await page.getByRole('menuitem', { name: 'Xóa tài khoản' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText('Lịch sử ca và giao dịch được giữ lại');
      await dialog.getByRole('button', { name: 'Huỷ' }).click();
      await expect(rows.filter({ hasText: employer.email })).toHaveCount(1);
    } finally {
      await context.close();
      await softDeleteUserViaApi(employer.id);
    }
  });
});
