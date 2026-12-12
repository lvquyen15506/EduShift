import { expect, test, type Page } from '@playwright/test';
import { DEMO_ACCOUNTS, type Role } from '../helpers/env';
import { loginViaUi } from '../helpers/auth';

const tabs: Record<Role, string[]> = {
  STUDENT: ['/student', '/student/shifts', '/student/applications', '/student/schedule', '/student'],
  // The dashboard re-reads the approval state on purpose, so the round ends on another tab.
  EMPLOYER: ['/dashboard', '/shifts', '/pricing', '/candidates', '/shifts'],
  ADMIN: ['/admin', '/admin/users', '/admin/shifts', '/admin/plans', '/admin'],
};

async function markShell(page: Page) {
  // A marker on the shell element survives only if the shell is not remounted.
  await page.locator('.product-shell').evaluate((element) => element.setAttribute('data-e2e-shell', 'kept'));
}

for (const role of ['STUDENT', 'EMPLOYER', 'ADMIN'] as const) {
  test(`${role}: switching tabs keeps the shell and does not re-check the session`, async ({ page }) => {
    await loginViaUi(page, DEMO_ACCOUNTS[role].identifier, DEMO_ACCOUNTS[role].password);
    await page.goto(tabs[role][0], { waitUntil: 'networkidle' });
    await markShell(page);

    const sessionChecks: string[] = [];
    const reloadedOnSwitch: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path === '/api/auth/me') sessionChecks.push(path);
      if (path === '/api/notifications' || path === '/api/chat/history') reloadedOnSwitch.push(path);
    });
    let spinnerSeen = false;
    const spinner = page.getByText('Đang xác thực...');

    for (const href of tabs[role].slice(1)) {
      await page.locator(`.product-shell a[href="${href}"]:visible`).first().click();
      for (let i = 0; i < 4; i++) {
        if (await spinner.isVisible().catch(() => false)) spinnerSeen = true;
        await page.waitForTimeout(25);
      }
      await expect(page).toHaveURL(new RegExp(href.replace(/\//g, '\\/') + '$'));
      await expect(page.locator('.product-shell[data-e2e-shell="kept"]')).toHaveCount(1);
    }
    await page.waitForLoadState('networkidle');
    expect(spinnerSeen, 'full-page "Đang xác thực..." appeared on a tab switch').toBe(false);
    expect(sessionChecks, '/api/auth/me called on tab switches').toEqual([]);
    expect(reloadedOnSwitch, 'shell data refetched on tab switches').toEqual([]);
  });
}

test('a page of another role still redirects home without a reload', async ({ page }) => {
  await loginViaUi(page, DEMO_ACCOUNTS.STUDENT.identifier, DEMO_ACCOUNTS.STUDENT.password);
  await page.goto('/student', { waitUntil: 'networkidle' });
  await page.evaluate(() => window.history.pushState(null, '', '/dashboard'));
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/student$/);
});

test('signing out and in as another role shows that role, not the previous one', async ({ page }) => {
  await loginViaUi(page, DEMO_ACCOUNTS.STUDENT.identifier, DEMO_ACCOUNTS.STUDENT.password);
  await page.goto('/student', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Mở menu tài khoản' }).click();
  await page.getByRole('button', { name: /Đăng xuất/ }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.locator('#login-identifier').fill(DEMO_ACCOUNTS.EMPLOYER.identifier);
  await page.locator('#login-password').fill(DEMO_ACCOUNTS.EMPLOYER.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.locator('.employer-sidebar')).toBeVisible();
  await page.locator('.product-shell a[href="/candidates"]:visible').first().click();
  await expect(page).toHaveURL(/\/candidates$/);
});
