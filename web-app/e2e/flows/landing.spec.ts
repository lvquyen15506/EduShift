import { expect, test, type Page } from '@playwright/test';
import { assertNoHorizontalOverflow } from '../helpers/guards';

const oneShift = {
  items: [
    {
      id: 'landing-e2e-shift',
      title: 'Phục vụ quán cà phê',
      company_name: 'Quán E2E',
      location: 'Cầu Giấy, Hà Nội',
      start_time: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      end_time: new Date(Date.now() + 3 * 86_400_000 + 4 * 3_600_000).toISOString(),
      hourly_rate: 30000,
      remaining_workers: 2,
    },
  ],
  total: 1,
  limit: 6,
  offset: 0,
};

async function openLanding(page: Page, shifts: typeof oneShift | { items: []; total: 0 }) {
  await page.route('**/api/public/shifts**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(shifts) }),
  );
  await page.goto('/', { waitUntil: 'networkidle' });
}

async function sectionOrder(page: Page): Promise<string[]> {
  return page
    .locator('main.landing > section[id], main.landing > section.landing-hero')
    .evaluateAll((nodes) => nodes.map((node) => node.id || 'hero'));
}

test.describe('Landing page', () => {
  test('with no open shifts the shift section is left out and sections follow the menu', async ({ page }) => {
    await openLanding(page, { items: [], total: 0 });

    await expect(page.locator('#ca-dang-tuyen')).toHaveCount(0);
    await expect(page.getByText('Hiện chưa có ca phù hợp')).toHaveCount(0);
    expect(await sectionOrder(page)).toEqual([
      'hero',
      'loi-ich',
      'cach-hoat-dong',
      'doanh-nghiep',
      'bang-gia',
    ]);

    // Each menu link lands on its own section.
    const menu = page.getByRole('navigation', { name: 'Điều hướng chính' });
    for (const [label, id] of [
      ['Lợi ích', 'loi-ich'],
      ['Cách hoạt động', 'cach-hoat-dong'],
      ['Doanh nghiệp', 'doanh-nghiep'],
      ['Bảng giá', 'bang-gia'],
    ]) {
      await expect(menu.getByRole('link', { name: label })).toHaveAttribute('href', `#${id}`);
    }
    await menu.getByRole('link', { name: 'Bảng giá' }).click();
    await expect(page.locator('#bang-gia')).toBeInViewport();
    await expect(page.locator('#bang-gia').getByText('BẢNG GIÁ', { exact: true })).toBeVisible();
  });

  test('with an open shift the shift section shows right after the hero', async ({ page }) => {
    await openLanding(page, oneShift);

    await expect(page.locator('#ca-dang-tuyen')).toBeVisible();
    await expect(page.locator('#ca-dang-tuyen').getByText('Phục vụ quán cà phê')).toBeVisible();
    expect((await sectionOrder(page)).slice(0, 2)).toEqual(['hero', 'ca-dang-tuyen']);
  });

  test('footer columns start on one line and links sit close together', async ({ page }) => {
    await openLanding(page, { items: [], total: 0 });
    const columns = page.locator('.landing-footer nav > div');
    await expect(columns).toHaveCount(3);
    const tops = await columns.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);

    const gaps = await page
      .locator('.landing-footer nav > div')
      .last()
      .locator('a')
      .evaluateAll((links) =>
        links
          .slice(1)
          .map((link, i) => link.getBoundingClientRect().top - links[i].getBoundingClientRect().bottom),
      );
    for (const gap of gaps) expect(gap).toBeLessThan(12);
  });

  test('phone width has no sideways scroll and the footer keeps its links', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openLanding(page, oneShift);
    await assertNoHorizontalOverflow(page, 'landing 375px');
    await expect(page.locator('.landing-footer').getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
