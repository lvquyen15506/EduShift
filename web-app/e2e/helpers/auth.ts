import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DEMO_ACCOUNTS, E2E_BASE_URL, type Role } from './env';

export type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

// Stay well inside the backend's 60s parallel-tab rotation grace window.
const ROLE_STATE_TTL_MS = 30_000;
const roleStates = new Map<Role, { state: StorageState; createdAt: number }>();

export async function loginViaUi(page: Page, identifier: string, password: string): Promise<void> {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByPlaceholder('Email hoặc MSSV').fill(identifier);
  await page.getByPlaceholder('Nhập mật khẩu').fill(password);
  await page.getByRole('button', { name: /Đăng nhập/i }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

export async function loginViaRequestContext(
  context: BrowserContext,
  identifier: string,
  password: string,
): Promise<void> {
  const response = await context.request.post(`${E2E_BASE_URL}/api/auth/login`, {
    data: { identifier, password, client: 'web' },
  });
  if (!response.ok()) {
    throw new Error(`Context login failed for ${identifier}: ${response.status()} ${await response.text()}`);
  }
}

export async function getRoleStorageState(browser: Browser, role: Role): Promise<StorageState> {
  const cached = roleStates.get(role);
  if (cached && Date.now() - cached.createdAt < ROLE_STATE_TTL_MS) {
    return cached.state;
  }

  const account = DEMO_ACCOUNTS[role];
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await loginViaUi(page, account.identifier, account.password);
    await page.waitForURL((url) => url.pathname.startsWith(account.homePath));
    const state = await context.storageState();
    roleStates.set(role, { state, createdAt: Date.now() });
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
