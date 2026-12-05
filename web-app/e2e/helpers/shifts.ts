import { expect, type Page } from '@playwright/test';

export function futureDateString(daysAhead = 3): string {
  const target = new Date();
  target.setDate(target.getDate() + daysAhead);
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export async function stubExternalGeocoding(page: Page): Promise<void> {
  await page.route('https://nominatim.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('https://photon.komoot.io/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"features":[]}' }),
  );
}

export interface CreateShiftInput {
  title: string;
  description?: string;
  location?: string;
  workers?: number;
  skills?: string;
  date?: string;
  hourlyRate?: number;
  start?: string;
  end?: string;
}

export async function createShiftViaUi(page: Page, input: CreateShiftInput): Promise<string> {
  await page.goto('/shifts/new', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Đăng ca làm việc', level: 1 })).toBeVisible();

  await page.locator('input[name="title"]').fill(input.title);
  await page.locator('textarea[name="description"]').fill(input.description ?? `Mô tả cho ${input.title}`);
  await page.locator('input[name="location"]').fill(input.location ?? 'Cơ sở E2E · Cầu Giấy, Hà Nội');
  await page.locator('input[name="required_workers"]').fill(String(input.workers ?? 1));
  if (input.skills !== undefined) {
    await page.locator('input[name="required_skills"]').fill(input.skills);
  }
  await page.locator('input[name="date"]').fill(input.date ?? futureDateString(3));
  await page.locator('input[name="hourly_rate"]').fill(String(input.hourlyRate ?? 55000));
  await page.locator('input[name="start"]').fill(input.start ?? '14:00');
  await page.locator('input[name="end"]').fill(input.end ?? '18:00');

  await page.getByRole('button', { name: /Đăng ca & tìm ứng viên/i }).click();
  await expect(page).toHaveURL(/\/candidates\?shift_id=/);

  const shiftId = new URL(page.url()).searchParams.get('shift_id');
  if (!shiftId) {
    throw new Error(`Expected shift_id query param in URL ${page.url()}`);
  }
  return shiftId;
}
