import { expect, test } from '@playwright/test';
import {
  closeShiftViaApi,
  createShiftViaApi,
  createStudentViaApi,
  createVerifiedEmployerViaApi,
  inviteStudentViaApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { uniquePrefix } from '../helpers/env';
import { assertNoHorizontalOverflow, attachErrorListeners } from '../helpers/guards';

const PASSWORD = 'EduShift123!';
const HOUR = 3600 * 1000;
const CONFLICT_TITLE = 'Ca này trùng giờ với ca bạn đã nhận';

/** 22:00 Vietnam time on Tuesday of next week, so the night and the day after share one calendar week. */
function nextTuesdayNight(): Date {
  const vnNow = new Date(Date.now() + 7 * HOUR);
  const daysSinceMonday = (vnNow.getUTCDay() + 6) % 7;
  const tuesday = Date.UTC(
    vnNow.getUTCFullYear(),
    vnNow.getUTCMonth(),
    vnNow.getUTCDate() - daysSinceMonday + 8,
  );
  return new Date(tuesday + 15 * HOUR);
}

test.describe('Flow: overnight shifts and overlapping shifts', () => {
  // The screens must show Vietnam time even on a computer set to another time zone.
  test.use({ timezoneId: 'America/New_York' });

  let employer: Awaited<ReturnType<typeof createVerifiedEmployerViaApi>>;
  let student: Awaited<ReturnType<typeof createStudentViaApi>>;
  const shiftIds: string[] = [];

  test.beforeAll(async () => {
    employer = await createVerifiedEmployerViaApi(uniquePrefix('night-emp'));
    student = await createStudentViaApi(uniquePrefix('night-stu'));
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

  async function postShift(title: string, start: Date, hours: number): Promise<string> {
    const id = await createShiftViaApi(employer.token, title, {
      start,
      end: new Date(start.getTime() + hours * HOUR),
    });
    shiftIds.push(id);
    return id;
  }

  test('overnight shift is clear everywhere and blocks overlapping shifts once accepted', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const night = nextTuesdayNight();
    const later = new Date(night.getTime() + 2 * HOUR);
    const nightTitle = uniquePrefix('night');
    const nightId = await postShift(nightTitle, night, 4);
    const invitedId = await postShift(uniquePrefix('overlap-invited'), later, 4);
    const openId = await postShift(uniquePrefix('overlap-open'), later, 4);
    // Both invitations are sent while the student is still free.
    await inviteStudentViaApi(employer.token, nightId, student.id);
    await inviteStudentViaApi(employer.token, invitedId, student.id);

    await loginViaUi(page, student.email, PASSWORD);
    const errors = attachErrorListeners(page);

    await page.goto(`/student/shifts?q=${encodeURIComponent(nightTitle)}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.job-card', { hasText: nightTitle })).toContainText('22:00 – 02:00 (hôm sau)');

    await page.goto(`/student/shifts/${nightId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.shift-stat-grid')).toContainText('22:00 – 02:00 (hôm sau)');
    await expect(page.getByText(CONFLICT_TITLE)).toHaveCount(0);
    await page.getByRole('button', { name: 'Nhận ca' }).click();
    await expect(page.getByText('Bạn đã được nhận ca này.')).toBeVisible();

    // The calendar shows it on Tuesday and, as a continuation, on Wednesday.
    await page.goto('/student/schedule', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Tuần sau' }).click();
    const days = page.locator('.schedule-day');
    const onDay = (index: number) => days.nth(index).locator('.schedule-event', { hasText: nightTitle });
    await expect(onDay(1)).toContainText('22:00 – 02:00 (hôm sau)');
    await expect(onDay(2)).toContainText('đến 02:00');
    await expect(onDay(2)).toContainText('tiếp từ hôm trước');
    await expect(page.locator('.schedule-event', { hasText: nightTitle })).toHaveCount(2);
    await expect(page.locator('.schedule-list-item', { hasText: nightTitle })).toHaveCount(1);

    // Not applied yet: applying would be pointless.
    await page.goto(`/student/shifts/${openId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CONFLICT_TITLE)).toBeVisible();
    await expect(page.getByText('trùng lịch đã khai báo')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ứng tuyển ca này' })).toBeDisabled();

    // Invited: accepting is blocked, declining still works.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/student/shifts/${invitedId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CONFLICT_TITLE)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nhận ca' })).toBeDisabled();
    await assertNoHorizontalOverflow(page, 'shift conflict on a phone');
    await page.getByRole('button', { name: 'Từ chối' }).click();
    await expect(page.getByText('Bạn đã từ chối lời mời nhận ca này.')).toBeVisible();
    await expect(page.getByText(CONFLICT_TITLE)).toHaveCount(0);
    errors.assertNoErrors('overnight and overlapping shifts');
  });

  test('a notification about several new shifts opens the shift list', async ({ page }) => {
    await loginViaUi(page, student.email, PASSWORD);
    await page.route('**/api/notifications', (route) =>
      route.fulfill({
        json: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            shift_id: null,
            title: 'Có 3 ca làm phù hợp',
            body: 'Phục vụ: 3 ca từ 21/12 đến 23/12 phù hợp với hồ sơ và lịch của bạn.',
            kind: 'MATCH',
            is_read: true,
            created_at: new Date().toISOString(),
          },
        ],
      }),
    );
    await page.goto('/notifications', { waitUntil: 'domcontentloaded' });
    const row = page.locator('.notification-row-button', { hasText: 'Có 3 ca làm phù hợp' });
    await expect(row).toContainText('Xem các ca đang tuyển');
    await row.click();
    await expect(page).toHaveURL(/\/student\/shifts$/);
  });
});
