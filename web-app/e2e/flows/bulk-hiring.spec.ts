import { expect, test, type Page } from '@playwright/test';
import {
  apiLogin,
  closeShiftViaApi,
  createStudentViaApi,
  createVerifiedEmployerViaApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { E2E_API_URL, uniquePrefix } from '../helpers/env';

const PASSWORD = 'EduShift123!';
const HOUR = 3600 * 1000;

type Student = { id: string; name: string; token: string };
type StudentApplication = { shift_id: string; status: string };

async function callApi<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${E2E_API_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

async function createShift(token: string, title: string, workers: number): Promise<string> {
  const start = Date.now() + 5 * 24 * HOUR;
  const shift = await callApi<{ id: string }>(token, 'POST', '/api/shifts', {
    title,
    location: 'Cầu Giấy, Hà Nội',
    start_time: new Date(start).toISOString(),
    end_time: new Date(start + 3 * HOUR).toISOString(),
    required_workers: workers,
  });
  return shift.id;
}

async function statusesFor(students: Student[], shiftId: string): Promise<(string | undefined)[]> {
  return Promise.all(
    students.map(async (student) => {
      const rows = await callApi<StudentApplication[]>(student.token, 'GET', '/api/student/applications');
      return rows.find((row) => row.shift_id === shiftId)?.status;
    }),
  );
}

const applicationRow = (page: Page, student: Student) =>
  page.locator('.application-row', { hasText: student.name });
const candidateCard = (page: Page, student: Student) =>
  page.locator('.candidate-list-item', { hasText: student.name });

test.describe('Flow: employer handles several candidates at once', () => {
  let prefix: string;
  let employer: Awaited<ReturnType<typeof createVerifiedEmployerViaApi>>;
  let students: Student[];
  let shiftId: string;

  test.beforeEach(async () => {
    prefix = uniquePrefix('bulk');
    students = [];
    shiftId = '';
    employer = await createVerifiedEmployerViaApi(prefix);
    for (const suffix of ['sv1', 'sv2', 'sv3']) {
      const created = await createStudentViaApi(`${prefix}-${suffix}`);
      const { access_token: token } = await apiLogin(created.email, PASSWORD);
      // createStudentViaApi names the student after the prefix.
      students.push({ id: created.id, name: `Sinh viên ${prefix}-${suffix}`, token });
    }
  });

  test.afterEach(async () => {
    if (shiftId) await closeShiftViaApi(employer.token, shiftId);
    for (const student of students) await softDeleteUserViaApi(student.id);
    if (employer) await softDeleteUserViaApi(employer.id);
  });

  async function openShiftWithApplicants(page: Page, workers: number) {
    shiftId = await createShift(employer.token, `${prefix}-shift`, workers);
    for (const student of students) {
      await callApi(student.token, 'POST', '/api/applications', { shift_id: shiftId });
    }
    await loginViaUi(page, employer.email, employer.password);
    await page.goto(`/candidates?shift_id=${shiftId}`, { waitUntil: 'networkidle' });
  }

  test('accepts up to the free seats, lists who did not fit, then rejects the rest', async ({ page }) => {
    test.setTimeout(90_000);
    await openShiftWithApplicants(page, 2);
    const panel = page.locator('.applications-panel').first();
    const result = panel.getByRole('status');

    await panel.getByRole('checkbox', { name: 'Chọn tất cả đơn chờ duyệt' }).check();
    await expect(panel.locator('.bulk-warning')).toContainText('Ca chỉ còn 2 chỗ');
    await panel.getByRole('button', { name: 'Nhận (3)' }).click();
    const acceptDialog = page.getByRole('dialog', { name: 'Nhận 3 người?' });
    await expect(acceptDialog).toContainText('1 người xếp sau sẽ không được nhận');
    await acceptDialog.getByRole('button', { name: 'Nhận 3 người' }).click();

    await expect(result).toContainText('Đã nhận 2 người.');
    await expect(result).toContainText('1 người không nhận được:');
    await expect(result.getByRole('listitem')).toHaveCount(1);
    await expect(result.getByRole('listitem')).toContainText('đủ người');
    await expect(panel.locator('.application-row', { hasText: 'Đã nhận ca' })).toHaveCount(2);

    // The shift is now full: the student left over stays selected and can only be rejected.
    await expect(panel.getByRole('button', { name: /^Nhận \(/ })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Từ chối (1)' }).click();
    await page
      .getByRole('dialog', { name: 'Từ chối 1 đơn?' })
      .getByRole('button', { name: 'Từ chối 1 đơn' })
      .click();
    await expect(result).toContainText('Đã từ chối 1 đơn.');

    expect((await statusesFor(students, shiftId)).sort()).toEqual(['ACCEPTED', 'ACCEPTED', 'REJECTED']);
    await result.getByRole('button', { name: 'Đóng kết quả' }).click();
    await expect(result).toBeEmpty();
  });

  test('rejects only the selected applications', async ({ page }) => {
    test.setTimeout(90_000);
    await openShiftWithApplicants(page, 2);
    const panel = page.locator('.applications-panel').first();
    const [first, second, third] = students;

    for (const student of [first, second]) {
      await applicationRow(panel.page(), student).getByRole('checkbox').check();
    }
    await panel.getByRole('button', { name: 'Từ chối (2)' }).click();
    await page
      .getByRole('dialog', { name: 'Từ chối 2 đơn?' })
      .getByRole('button', { name: 'Từ chối 2 đơn' })
      .click();

    await expect(panel.getByRole('status')).toContainText('Đã từ chối 2 đơn.');
    for (const student of [first, second]) {
      await expect(applicationRow(page, student)).toContainText('Không được chọn');
      await expect(applicationRow(page, student).getByRole('checkbox')).toHaveCount(0);
    }
    await expect(applicationRow(page, third)).toContainText('Chờ duyệt');
    expect(await statusesFor(students, shiftId)).toEqual(['REJECTED', 'REJECTED', 'PENDING']);
  });

  test('invites several suggested students, who then see the invitation', async ({ page }) => {
    test.setTimeout(90_000);
    shiftId = await createShift(employer.token, `${prefix}-shift`, 2);
    const invited = students.slice(0, 2);
    await loginViaUi(page, employer.email, employer.password);
    await page.goto(`/candidates?shift_id=${shiftId}`, { waitUntil: 'networkidle' });

    for (const student of invited) await candidateCard(page, student).getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Mời (2)' }).click();
    await page
      .getByRole('dialog', { name: 'Mời 2 người?' })
      .getByRole('button', { name: 'Mời 2 người' })
      .click();

    await expect(page.locator('.candidate-column').getByRole('status')).toContainText('Đã mời 2 người.');
    for (const student of invited) {
      await expect(candidateCard(page, student)).toContainText('Được mời nhận ca');
      await expect(candidateCard(page, student).getByRole('checkbox')).toHaveCount(0);
    }
    expect(await statusesFor(students, shiftId)).toEqual(['INVITED', 'INVITED', undefined]);

    // The card still opens the profile.
    await candidateCard(page, students[2]).getByRole('link').click();
    await expect(page).toHaveURL(new RegExp(`/profiles/student/${students[2].id}`));
  });
});
