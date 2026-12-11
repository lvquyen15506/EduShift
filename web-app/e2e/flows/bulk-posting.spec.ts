import { expect, test, type Page } from '@playwright/test';
import { closeShiftViaApi, createVerifiedEmployerViaApi, softDeleteUserViaApi } from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';
import { attachErrorListeners } from '../helpers/guards';
import { stubExternalGeocoding } from '../helpers/shifts';

const DAY_MS = 24 * 3600 * 1000;
const VN_OFFSET_MS = 7 * 3600 * 1000;

type ApiShift = { id: string; title: string; start_time: string; end_time: string };

/** Vietnam calendar day (YYYY-MM-DD) `ahead` days from now. */
function vnDay(ahead: number): string {
  return new Date(Date.now() + VN_OFFSET_MS + ahead * DAY_MS).toISOString().slice(0, 10);
}

function dayMonthYear(day: string): string {
  return day.split('-').reverse().join('/');
}

async function fillDetails(page: Page, title: string): Promise<void> {
  await page.goto('/shifts/new', { waitUntil: 'networkidle' });
  await page.locator('input[name="title"]').fill(title);
  await page.locator('textarea[name="description"]').fill('Ca đêm E2E');
  await page.locator('input[name="location"]').fill('Cầu Giấy, Hà Nội');
  await page.locator('input[name="hourly_rate"]').fill('50000');
  await page.locator('input[name="start"]').fill('22:00');
  await page.locator('input[name="end"]').fill('02:00');
}

/** Add every day between the two dates with the range helper. */
async function addRange(page: Page, from: string, to: string): Promise<void> {
  await page.getByRole('radio', { name: 'Nhiều ngày' }).check();
  const range = page.getByRole('group', { name: 'Thêm ngày theo khoảng' });
  await range.getByLabel('Từ ngày').fill(from);
  await range.getByLabel('Đến ngày').fill(to);
  for (const weekday of await range.getByRole('checkbox').all()) await weekday.check();
  await range.getByRole('button', { name: 'Thêm các ngày này' }).click();
}

async function listShifts(token: string): Promise<ApiShift[]> {
  const res = await fetch(`${E2E_API_URL}/api/shifts`, { headers: { Authorization: `Bearer ${token}` } });
  expect(res.ok).toBe(true);
  return (await res.json()) as ApiShift[];
}

test.describe('Flow: post one shift on many days', () => {
  let employer: Awaited<ReturnType<typeof createVerifiedEmployerViaApi>>;

  test.beforeEach(async ({ page }) => {
    employer = await createVerifiedEmployerViaApi(uniquePrefix('bulk'));
    await stubExternalGeocoding(page);
    await loginViaUi(page, employer.email, employer.password);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test.afterEach(async () => {
    if (!employer) return;
    for (const shift of await listShifts(employer.token)) await closeShiftViaApi(employer.token, shift.id);
    await softDeleteUserViaApi(employer.id);
  });

  test('employer posts three overnight shifts at once', async ({ page }) => {
    const errors = attachErrorListeners(page);
    const title = uniquePrefix('night');
    const days = [vnDay(3), vnDay(4), vnDay(5)];

    await fillDetails(page, title);
    await expect(page.getByText('Kết thúc 02:00 hôm sau')).toBeVisible();

    // Four days through the range, then one removed with its chip
    await addRange(page, days[0], vnDay(6));
    await page.getByRole('button', { name: new RegExp(`^Bỏ .*${dayMonthYear(vnDay(6))}$`) }).click();

    const preview = page.getByRole('region', { name: 'Các ca sẽ đăng' });
    await expect(preview.getByRole('listitem')).toHaveCount(3);
    for (const [index, day] of days.entries()) {
      const row = preview.getByRole('listitem').nth(index);
      await expect(row).toContainText(dayMonthYear(day));
      await expect(row).toContainText('22:00 – 02:00 (hôm sau)');
    }
    // A new employer has the 5 posts of the Free plan
    await expect(page.getByText('Sẽ dùng 3 lượt, còn lại 2')).toBeVisible();

    await page.getByRole('button', { name: 'Đăng 3 ca' }).click();
    await expect(page.getByRole('heading', { name: 'Đã đăng 3 ca' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Xem danh sách ca' })).toHaveAttribute('href', '/shifts');

    const shifts = (await listShifts(employer.token)).filter((shift) => shift.title === title);
    const instants = shifts.map((shift) => [Date.parse(shift.start_time), Date.parse(shift.end_time)]);
    const expected = days.map((day) => {
      const start = Date.parse(`${day}T22:00:00+07:00`);
      return [start, start + 4 * 3600 * 1000];
    });
    expect(instants).toEqual(expected);

    // The edit form shows the overnight shift unchanged
    await page.goto(`/shifts/${shifts[0].id}/edit`, { waitUntil: 'networkidle' });
    await expect(page.locator('input[name="date"]')).toHaveValue(days[0]);
    await expect(page.locator('input[name="start"]')).toHaveValue('22:00');
    await expect(page.locator('input[name="end"]')).toHaveValue('02:00');
    await expect(page.getByText('Kết thúc 02:00 hôm sau')).toBeVisible();
    errors.assertNoErrors('bulk posting');
  });

  test('more days than the plan allows disables submit', async ({ page }) => {
    await fillDetails(page, uniquePrefix('too-many'));
    await addRange(page, vnDay(3), vnDay(9));

    const quota = page.locator('.post-quota');
    await expect(quota).toContainText('Cần 7 lượt nhưng gói hiện tại chỉ còn 5, thiếu 2 lượt');
    await expect(quota.getByRole('link')).toHaveAttribute('href', '/pricing');
    await expect(page.getByRole('button', { name: 'Đăng 7 ca' })).toBeDisabled();

    // Removing the extra days makes it possible again
    for (const ahead of [8, 9])
      await page.getByRole('button', { name: new RegExp(`^Bỏ .*${dayMonthYear(vnDay(ahead))}$`) }).click();
    await expect(quota).toContainText('Sẽ dùng 5 lượt, còn lại 0');
    await expect(page.getByRole('button', { name: 'Đăng 5 ca' })).toBeEnabled();
  });
});
