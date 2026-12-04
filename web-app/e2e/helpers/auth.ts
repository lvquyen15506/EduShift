import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DEMO_ACCOUNTS, type Role } from './env';

export type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

export async function loginViaUi(page: Page, identifier: string, password: string): Promise<void> {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByPlaceholder('Email hoặc MSSV').fill(identifier);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: /Đăng nhập/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const roleStates = new Map<Role, StorageState>();

export async function getRoleStorageState(browser: Browser, role: Role): Promise<StorageState> {
  const cached = roleStates.get(role);
  if (cached) {
    return cached;
  }

  const account = DEMO_ACCOUNTS[role];
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await loginViaUi(page, account.identifier, account.password);
    await page.waitForURL((url) => url.pathname.startsWith(account.homePath));
    const state = await context.storageState();
    roleStates.set(role, state);
    return state;
  } finally {
    await context.close();
  }
}

export async function newRoleContext(
  browser: Browser,
  role: Role,
  viewport?: { width: number; height: number } | null,
): Promise<BrowserContext> {
  const storageState = await getRoleStorageState(browser, role);
  return browser.newContext({
    storageState,
    ...(viewport ? { viewport } : {}),
  });
}
