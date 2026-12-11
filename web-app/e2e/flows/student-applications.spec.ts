import { expect, test } from '@playwright/test';
import {
  closeShiftViaApi,
  createShiftViaApi,
  createStudentViaApi,
  createVerifiedEmployerViaApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';
import { attachErrorListeners } from '../helpers/guards';

const PASSWORD = 'EduShift123!';

test.describe('Flow: Student applications (Ca của tôi)', () => {
  let employer: Awaited<ReturnType<typeof createVerifiedEmployerViaApi>>;
  let student: Awaited<ReturnType<typeof createStudentViaApi>>;
  const shiftIds: string[] = [];

  test.beforeAll(async () => {
    employer = await createVerifiedEmployerViaApi(uniquePrefix('stu-emp'));
    student = await createStudentViaApi(uniquePrefix('stu'));
  });

  test.afterAll(async () => {
    for (const shiftId of shiftIds) {
      await closeShiftViaApi(employer.token, shiftId);
    }
    if (employer?.id) {
      await softDeleteUserViaApi(employer.id);
    }
    if (student?.id) {
      await softDeleteUserViaApi(student.id);
    }
  });

  test('student applies, withdraws and applies again', async ({ page }) => {
    const title = uniquePrefix('apply');
    shiftIds.push(await createShiftViaApi(employer.token, title));

    await loginViaUi(page, student.email, PASSWORD);
    const errors = attachErrorListeners(page);
    await page.goto(`/student/shifts?q=${encodeURIComponent(title)}`, { waitUntil: 'domcontentloaded' });
    const card = page.locator('.job-card', { hasText: title });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Ứng tuyển ca này' }).click();
    await expect(card.getByText('Chờ duyệt')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Ứng tuyển ca này' })).toHaveCount(0);

    await page.goto('/student/applications?tab=pending', { waitUntil: 'domcontentloaded' });
    const pending = page.locator('.application-card', { hasText: title });
    await expect(pending).toBeVisible();
    await pending.getByRole('button', { name: 'Rút đơn' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rút đơn' }).click();
    await expect(pending).toHaveCount(0);

    await page.goto('/student/applications?tab=done', { waitUntil: 'domcontentloaded' });
    const withdrawn = page.locator('.application-card', { hasText: title });
    await expect(withdrawn.getByText('Đã rút đơn')).toBeVisible();
    await withdrawn.getByRole('button', { name: 'Ứng tuyển lại' }).click();
    await expect(withdrawn).toHaveCount(0);

    await page.goto('/student/applications?tab=pending', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.application-card', { hasText: title })).toBeVisible();
    errors.assertNoErrors('apply, withdraw, apply again');
  });

  test('student accepts an invitation, then requests leave', async ({ page }) => {
    const title = uniquePrefix('invite');
    const shiftId = await createShiftViaApi(employer.token, title);
    shiftIds.push(shiftId);
    const invite = await fetch(`${E2E_API_URL}/api/shifts/${encodeURIComponent(shiftId)}/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${employer.token}` },
      body: JSON.stringify({ student_id: student.id }),
    });
    expect(invite.status, await invite.text()).toBe(201);

    await loginViaUi(page, student.email, PASSWORD);
    const errors = attachErrorListeners(page);
    await page.goto('/student/applications?tab=pending', { waitUntil: 'domcontentloaded' });
    await expect(
      page.locator('.application-card', { hasText: title }).getByText('Được mời nhận ca'),
    ).toBeVisible();

    await page.goto(`/student/shifts/${shiftId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Bạn được mời nhận ca này')).toBeVisible();
    await page.getByRole('button', { name: 'Nhận ca' }).click();
    await expect(page.getByText('Bạn đã được nhận ca này.')).toBeVisible();

    await page.getByRole('button', { name: 'Xin nghỉ' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Lý do xin nghỉ/).fill('Em có lịch thi đột xuất');
    await dialog.getByRole('button', { name: 'Gửi yêu cầu' }).click();
    await expect(page.getByText('Bạn đã xin nghỉ ca này, đang chờ doanh nghiệp duyệt.')).toBeVisible();
    await expect(page.getByText('Lý do xin nghỉ của bạn')).toBeVisible();

    await page.goto('/student/applications?tab=upcoming', { waitUntil: 'domcontentloaded' });
    await expect(
      page.locator('.application-card', { hasText: title }).getByText('Đang xin nghỉ'),
    ).toBeVisible();
    errors.assertNoErrors('invite, accept, request leave');
  });
});
