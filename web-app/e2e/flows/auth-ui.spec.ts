import { expect, test } from '@playwright/test';
import { assertNoHorizontalOverflow } from '../helpers/guards';

test.describe('Auth pages UI', () => {
  test('login: empty submit shows Vietnamese errors under both fields and focuses the first', async ({
    page,
  }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Chào mừng trở lại', level: 1 })).toBeVisible();
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();

    await expect(page.locator('#login-identifier-error')).toHaveText('Vui lòng nhập email hoặc MSSV');
    await expect(page.locator('#login-password-error')).toHaveText('Vui lòng nhập mật khẩu');
    await expect(page.locator('#login-identifier')).toBeFocused();
    await expect(page.locator('#login-identifier')).toHaveAttribute('aria-invalid', 'true');

    // Typing clears that field's error.
    await page.locator('#login-identifier').fill('sv001');
    await expect(page.locator('#login-identifier-error')).toHaveCount(0);

    // Forgot-password link sits on the password label row; home link is there.
    await expect(page.getByRole('link', { name: 'Quên mật khẩu?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    await expect(page.getByRole('link', { name: /Trang chủ/ })).toHaveAttribute('href', '/');
  });

  test('login: password can be shown and hidden', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    const password = page.locator('#login-password');
    await password.fill('secret123');
    await expect(password).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Hiện mật khẩu' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Ẩn mật khẩu' }).click();
    await expect(password).toHaveAttribute('type', 'password');
  });

  test('register: empty submit lists every missing field in Vietnamese, no browser bubble', async ({
    page,
  }) => {
    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();

    await expect(page.locator('#register-name-error')).toHaveText('Vui lòng nhập họ và tên');
    await expect(page.locator('#register-identifier-error')).toHaveText('Vui lòng nhập MSSV');
    await expect(page.locator('#register-email-error')).toHaveText('Vui lòng nhập email');
    await expect(page.locator('#register-password-error')).toHaveText('Vui lòng nhập mật khẩu');
    await expect(page.locator('#register-consent-error')).toBeVisible();
    await expect(page.locator('#register-name')).toBeFocused();
    // Still on the details step: nothing was sent.
    await expect(page.getByRole('heading', { name: 'Tạo tài khoản', level: 1 })).toBeVisible();

    await page.locator('#register-email').fill('not-an-email');
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();
    await expect(page.locator('#register-email-error')).toContainText('Email chưa đúng định dạng');
  });

  test('register: password checklist turns green as the rules are met', async ({ page }) => {
    await page.goto('/register', { waitUntil: 'networkidle' });
    const rules = page.getByRole('list', { name: 'Điều kiện mật khẩu' });
    await expect(rules.getByText('(chưa đạt)')).toHaveCount(3);
    await page.locator('#register-password').fill('abc');
    await expect(rules.getByText('(đã đạt)')).toHaveCount(1);
    await page.locator('#register-password').fill('abcdefg1');
    await expect(rules.getByText('(đã đạt)')).toHaveCount(3);
  });

  test('register?role=employer opens on the business tab with its own story', async ({ page }) => {
    await page.goto('/register?role=employer', { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Doanh nghiệp' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#register-tax-code')).toBeVisible();
    await expect(page.getByText('DÀNH CHO DOANH NGHIỆP')).toBeVisible();

    await page.getByRole('button', { name: 'Sinh viên' }).click();
    await expect(page.locator('#register-identifier')).toBeVisible();
    await expect(page.getByText('DÀNH CHO SINH VIÊN')).toBeVisible();
  });

  test('landing employer button opens the business tab', async ({ page }) => {
    await page.route('**/api/public/shifts**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{"items":[],"total":0}' }),
    );
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: /Bắt đầu tuyển dụng/ }).click();
    await expect(page).toHaveURL(/\/register\?role=employer/);
    await expect(page.getByRole('button', { name: 'Doanh nghiệp' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('forgot password: empty and bad email are caught on the page', async ({ page }) => {
    await page.goto('/forgot-password', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();
    await expect(page.locator('#reset-email-error')).toHaveText('Vui lòng nhập email');
    await page.locator('#reset-email').fill('abc');
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();
    await expect(page.locator('#reset-email-error')).toContainText('Email chưa đúng định dạng');
  });

  for (const path of ['/login', '/register', '/forgot-password']) {
    test(`${path} fits a 375px phone without sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(path, { waitUntil: 'networkidle' });
      await assertNoHorizontalOverflow(page, `${path} 375px`);
      await expect(page.getByRole('link', { name: /Trang chủ/ })).toBeVisible();
    });
  }
});
