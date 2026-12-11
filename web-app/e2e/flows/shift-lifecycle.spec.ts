import { expect, test } from '@playwright/test';
import {
  closeShiftViaApi,
  createStudentViaApi,
  createVerifiedEmployerViaApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';
import { attachErrorListeners } from '../helpers/guards';
import { createShiftViaUi, futureDateString, stubExternalGeocoding } from '../helpers/shifts';

test.describe('Flow: Shift lifecycle & validation', () => {
  let employer: Awaited<ReturnType<typeof createVerifiedEmployerViaApi>>;
  // Its own student: the demo one may already hold a shift at the same time.
  let student: Awaited<ReturnType<typeof createStudentViaApi>>;
  let studentPrefix: string;
  const createdShiftIds: string[] = [];

  test.beforeAll(async () => {
    employer = await createVerifiedEmployerViaApi(uniquePrefix('emp'));
    studentPrefix = uniquePrefix('sv');
    student = await createStudentViaApi(studentPrefix);
  });

  test.afterAll(async () => {
    for (const shiftId of createdShiftIds) {
      await closeShiftViaApi(employer.token, shiftId);
    }
    if (student?.id) {
      await softDeleteUserViaApi(student.id);
    }
    if (employer?.id) {
      await softDeleteUserViaApi(employer.id);
    }
  });

  test('employer creates a shift -> appears in /shifts, student applies, employer accepts -> appears in student schedule', async ({
    browser,
  }) => {
    const shiftTitle = uniquePrefix('shift');
    const shiftDate = futureDateString(2);

    const empContext = await browser.newContext();
    const empPage = await empContext.newPage();
    const empErrors = attachErrorListeners(empPage);
    await stubExternalGeocoding(empPage);

    let shiftId = '';
    try {
      await loginViaUi(empPage, employer.email, employer.password);
      shiftId = await createShiftViaUi(empPage, {
        title: shiftTitle,
        description: 'Phục vụ sự kiện E2E',
        location: 'Quán E2E · Hai Bà Trưng, Hà Nội',
        skills: 'Phục vụ, Giao tiếp',
        date: shiftDate,
        hourlyRate: 60000,
        start: '14:00',
        end: '18:00',
      });
      createdShiftIds.push(shiftId);

      // Verify created shift appears in /shifts
      await empPage.goto('/shifts', { waitUntil: 'domcontentloaded' });
      await expect(empPage.getByRole('heading', { name: 'Ca làm việc', level: 1 })).toBeVisible();
      await expect(empPage.locator('.table-row', { hasText: shiftTitle })).toBeVisible();
      empErrors.assertNoErrors('employer create shift');
    } finally {
      await empContext.close();
    }

    // Student finds that shift and applies
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    const studentErrors = attachErrorListeners(studentPage);
    try {
      await loginViaUi(studentPage, student.email, 'EduShift123!');
      await studentPage.goto(`/student/shifts?q=${encodeURIComponent(shiftTitle)}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(studentPage.getByRole('heading', { name: 'Ca làm phù hợp', level: 1 })).toBeVisible();

      const shiftCard = studentPage.locator('.job-card', { hasText: shiftTitle });
      await expect(shiftCard).toBeVisible();
      await shiftCard.getByRole('link', { name: 'Xem chi tiết ca' }).click();

      await expect(studentPage).toHaveURL(new RegExp(`/student/shifts/${shiftId}`));
      await expect(studentPage.getByRole('heading', { name: shiftTitle, level: 1 })).toBeVisible();
      await studentPage.getByRole('button', { name: 'Ứng tuyển ca này' }).click();
      await expect(studentPage.getByText('Đang chờ doanh nghiệp duyệt').first()).toBeVisible();
      studentErrors.assertNoErrors('student apply shift');
    } finally {
      await studentContext.close();
    }

    // Employer sees applicant and accepts
    const empAcceptContext = await browser.newContext();
    const empAcceptPage = await empAcceptContext.newPage();
    const empAcceptErrors = attachErrorListeners(empAcceptPage);
    try {
      await loginViaUi(empAcceptPage, employer.email, employer.password);
      await empAcceptPage.goto(`/candidates?shift_id=${encodeURIComponent(shiftId)}`, {
        waitUntil: 'domcontentloaded',
      });
      await expect(empAcceptPage.getByRole('heading', { name: 'Ứng viên phù hợp', level: 1 })).toBeVisible();

      const appRow = empAcceptPage.locator('.application-row', { hasText: studentPrefix }).first();
      await expect(appRow).toBeVisible();
      await expect(appRow).toContainText('Chờ duyệt');
      await appRow.getByRole('button', { name: 'Chấp nhận' }).click();

      await expect(appRow).toContainText('Đã nhận');
      empAcceptErrors.assertNoErrors('employer accept applicant');
    } finally {
      await empAcceptContext.close();
    }

    // Student sees the accepted shift in /student/schedule
    const studentSchedContext = await browser.newContext();
    const studentSchedPage = await studentSchedContext.newPage();
    const studentSchedErrors = attachErrorListeners(studentSchedPage);
    try {
      await loginViaUi(studentSchedPage, student.email, 'EduShift123!');
      await studentSchedPage.goto('/student/schedule', { waitUntil: 'domcontentloaded' });
      await expect(
        studentSchedPage.getByRole('heading', { name: 'Lịch học & lịch rảnh', level: 1 }),
      ).toBeVisible();

      // Check the declared schedule list shows the accepted shift
      const listItem = studentSchedPage.locator('.schedule-list-item', { hasText: shiftTitle });
      await expect(listItem).toBeVisible();
      await expect(listItem).toContainText('Ca làm');
      await expect(listItem).toContainText('Ca đã nhận');

      // Check weekly calendar grid (advance to next week if shiftDate falls in next week)
      const eventInCurrentWeek = studentSchedPage.locator('.schedule-event', { hasText: shiftTitle });
      if ((await eventInCurrentWeek.count()) === 0) {
        await studentSchedPage.getByRole('button', { name: 'Tuần sau' }).click();
      }
      await expect(studentSchedPage.locator('.schedule-event', { hasText: shiftTitle })).toBeVisible();
      studentSchedErrors.assertNoErrors('student schedule after accept');
    } finally {
      await studentSchedContext.close();
    }
  });

  test('create-shift validation blocks empty fields, end equal to start, and negative wage', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = attachErrorListeners(page);
    await stubExternalGeocoding(page);

    try {
      await loginViaUi(page, employer.email, employer.password);

      const beforeRes = await fetch(`${E2E_API_URL}/api/shifts`, {
        headers: { Authorization: `Bearer ${employer.token}` },
      });
      const beforeCount = ((await beforeRes.json()) as unknown[]).length;

      await page.goto('/shifts/new', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: 'Đăng ca làm việc', level: 1 })).toBeVisible();

      // 1) Empty fields: native required constraint blocks submission
      await page.getByRole('button', { name: /Đăng ca & tìm ứng viên/i }).click();
      await expect(page).toHaveURL(/\/shifts\/new/);
      const emptyTitleInvalid = await page
        .locator('input[name="title"]')
        .evaluate((el: HTMLInputElement) => !el.validity.valid);
      expect(emptyTitleInvalid).toBe(true);

      // 2) End equal to start (an earlier end means the next day): custom submit handler renders error Alert
      await page.locator('input[name="title"]').fill(uniquePrefix('invalid-time'));
      await page.locator('textarea[name="description"]').fill('Test validation');
      await page.locator('input[name="location"]').fill('Hà Nội');
      await page.locator('input[name="date"]').fill(futureDateString(4));
      await page.locator('input[name="hourly_rate"]').fill('50000');
      await page.locator('input[name="start"]').fill('18:00');
      await page.locator('input[name="end"]').fill('18:00');
      await page.getByRole('button', { name: /Đăng ca & tìm ứng viên/i }).click();

      await expect(page.locator('.ant-alert-error')).toContainText('Giờ kết thúc phải khác giờ bắt đầu.');
      await expect(page).toHaveURL(/\/shifts\/new/);

      // 3) Negative wage: min=1000 constraint blocks submission
      await page.locator('input[name="start"]').fill('09:00');
      await page.locator('input[name="end"]').fill('12:00');
      await page.locator('input[name="hourly_rate"]').fill('-5000');
      await page.getByRole('button', { name: /Đăng ca & tìm ứng viên/i }).click();

      await expect(page).toHaveURL(/\/shifts\/new/);
      const rateInvalid = await page
        .locator('input[name="hourly_rate"]')
        .evaluate((el: HTMLInputElement) => !el.validity.valid && el.validity.rangeUnderflow);
      expect(rateInvalid).toBe(true);

      const afterRes = await fetch(`${E2E_API_URL}/api/shifts`, {
        headers: { Authorization: `Bearer ${employer.token}` },
      });
      const afterCount = ((await afterRes.json()) as unknown[]).length;
      expect(afterCount).toBe(beforeCount);

      errors.assertNoErrors('create-shift validation');
    } finally {
      await context.close();
    }
  });
});
