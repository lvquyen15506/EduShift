import { expect, test } from '@playwright/test';
import { findUserIdByEmailViaAdminApi, softDeleteUserViaApi } from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { DEMO_ACCOUNTS, uniquePrefix } from '../helpers/env';
import { attachErrorListeners } from '../helpers/guards';
import { waitForOtpCode } from '../helpers/mailpit';

test.describe('Flow: Auth & Email OTP registration', () => {
  test('new e2e student registers with email OTP from Mailpit and logs in', async ({ page }) => {
    const collector = attachErrorListeners(page);
    const prefix = uniquePrefix('student');
    const email = `${prefix}@example.com`.toLowerCase();
    const password = 'EduShift123!';
    let createdUserId: string | null = null;

    try {
      await page.goto('/register', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: 'Tạo tài khoản', level: 1 })).toBeVisible();

      await page.locator('#register-name').fill(`Student ${prefix}`);
      await page.locator('#register-identifier').fill(prefix);
      await page.locator('#register-email').fill(email);
      await page.locator('#register-password').fill(password);
      await page.locator('#register-consent').check();

      const requestedAt = Date.now();
      await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();

      await expect(page.getByRole('heading', { name: 'Xác nhận email', level: 1 })).toBeVisible();
      await expect(page.getByText(/Mã OTP đã được gửi đến email/i)).toBeVisible();

      const otpCode = await waitForOtpCode(email, { afterMs: requestedAt });
      await page.locator('#register-code').fill(otpCode);
      await page.getByRole('button', { name: 'Xác nhận và tạo tài khoản' }).click();

      await expect(page.getByRole('heading', { name: 'Tài khoản đã sẵn sàng', level: 1 })).toBeVisible();
      await expect(page.getByText('Đăng ký thành công')).toBeVisible();

      createdUserId = await findUserIdByEmailViaAdminApi(email);
      expect(createdUserId).toBeTruthy();

      await page.getByRole('link', { name: 'Đi đến đăng nhập' }).click();
      await expect(page).toHaveURL(/\/login/);

      await loginViaUi(page, prefix, password);
      await expect(page).toHaveURL(/\/student$/);
      await expect(
        page.getByRole('heading', { name: 'Chọn ca vừa lịch học của bạn', level: 1 }),
      ).toBeVisible();

      collector.assertNoErrors('student OTP registration');
    } finally {
      if (createdUserId) {
        await softDeleteUserViaApi(createdUserId);
      }
    }
  });

  test('login with wrong password shows an error alert', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.locator('#login-identifier').fill(DEMO_ACCOUNTS.STUDENT.identifier);
    await page.locator('#login-password').fill('WrongPassword999!');
    await page.getByRole('button', { name: /Đăng nhập/i }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Sai thông tin đăng nhập hoặc mật khẩu' }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect(pageErrors, 'Unexpected uncaught page errors').toEqual([]);
  });

  test('registering with password without digits shows the password rule message without calling the API', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    let registerApiCalled = false;
    await page.route('**/api/auth/register', async (route) => {
      registerApiCalled = true;
      await route.abort();
    });

    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.locator('#register-name').fill('Student Weak Password');
    await page.locator('#register-identifier').fill('sv_weak_pw');
    await page.locator('#register-email').fill('weak-password@example.com');
    await page.locator('#register-password').fill('abcdefgh');
    await page.locator('#register-consent').check();
    await page.getByRole('button', { name: 'Gửi mã xác nhận' }).click();

    await expect(
      page.getByRole('alert').filter({ hasText: 'Mật khẩu cần ít nhất 8 ký tự, gồm cả chữ và số' }),
    ).toBeVisible();
    expect(registerApiCalled, 'Register API should not be called for invalid password').toBe(false);
    await expect(page).toHaveURL(/\/register/);
    expect(pageErrors, 'Unexpected uncaught page errors').toEqual([]);
  });

  test('access token is never persisted in localStorage, reload stays signed in, logout revokes session', async ({
    page,
  }) => {
    const collector = attachErrorListeners(page);

    await loginViaUi(page, DEMO_ACCOUNTS.STUDENT.identifier, DEMO_ACCOUNTS.STUDENT.password);
    await expect(page).toHaveURL(/\/student$/);
    await expect(page.getByRole('heading', { name: 'Chọn ca vừa lịch học của bạn', level: 1 })).toBeVisible();

    const storageDump = await page.evaluate(() => {
      const entries: Record<string, string | null> = {};
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key) entries[key] = window.localStorage.getItem(key);
      }
      return entries;
    });

    expect(JSON.stringify(storageDump)).not.toContain('access_token');
    expect(JSON.stringify(storageDump)).not.toContain('refresh_token');
    expect(storageDump.user).toBeTruthy();
    const storedUser = JSON.parse(storageDump.user!) as { role?: string; access_token?: string };
    expect(storedUser.role).toBe('STUDENT');
    expect(storedUser.access_token).toBeUndefined();

    // Reloading wipes memory token; AuthGuard must refresh from the HttpOnly cookie.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/student$/);
    await expect(page.getByRole('heading', { name: 'Chọn ca vừa lịch học của bạn', level: 1 })).toBeVisible();

    // Logging out revokes the cookie; reloading or revisiting protected routes redirects to /login.
    await page.getByRole('button', { name: 'Mở menu tài khoản' }).click();
    await page.getByRole('button', { name: /Đăng xuất/i }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/student', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/login\?next=%2Fstudent/);

    collector.assertNoErrors('cookie refresh & logout session lifecycle');
  });
});
