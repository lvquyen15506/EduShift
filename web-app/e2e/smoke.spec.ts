import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  adminLogin,
  apiLogin,
  closeShiftViaApi,
  createShiftViaApi,
  createVerifiedEmployerViaApi,
  softDeleteUserViaApi,
} from './helpers/api';
import { newRoleContext } from './helpers/auth';
import { DEMO_ACCOUNTS, E2E_API_URL, uniquePrefix, type Role } from './helpers/env';
import { assertNoHorizontalOverflow, attachErrorListeners } from './helpers/guards';

async function verifyPage(
  page: Page,
  path: string,
  heading: string | RegExp,
  options: { headingLevel?: 1 | 2 } = {},
): Promise<void> {
  const collector = attachErrorListeners(page);
  await page.goto(path, { waitUntil: 'domcontentloaded' });

  const locator = options.headingLevel
    ? page.getByRole('heading', { name: heading, level: options.headingLevel })
    : page.getByRole('heading', { name: heading }).first();
  await expect(locator).toBeVisible();

  // Wait for any AuthGuard spin or Ant Design skeleton loaders to settle before measuring overflow.
  await expect(page.locator('.auth-loading')).toHaveCount(0);
  await expect(page.locator('.ant-skeleton')).toHaveCount(0);

  await assertNoHorizontalOverflow(page, path);
  collector.assertNoErrors(path);
}

async function verifyRouteInContext(
  context: BrowserContext,
  path: string,
  heading: string | RegExp,
  options: { headingLevel?: 1 | 2 } = {},
): Promise<void> {
  const page = await context.newPage();
  try {
    await verifyPage(page, path, heading, options);
  } finally {
    await page.close();
  }
}

async function getDynamicIds() {
  const [adminAuth, employerAuth] = await Promise.all([
    adminLogin(),
    apiLogin(DEMO_ACCOUNTS.EMPLOYER.identifier, DEMO_ACCOUNTS.EMPLOYER.password),
  ]);

  const usersRes = await fetch(
    `${E2E_API_URL}/api/admin/users?q=${encodeURIComponent(DEMO_ACCOUNTS.STUDENT.identifier)}`,
    {
      headers: { Authorization: `Bearer ${adminAuth.access_token}` },
    },
  );
  const users = (await usersRes.json()) as Array<{ id: string; username: string | null; name: string }>;
  const studentUser = users.find((u) => u.username === DEMO_ACCOUNTS.STUDENT.identifier);
  if (!studentUser) {
    throw new Error('Seeded student sv001 not found for smoke test of /profiles/student/[id]');
  }

  // Ensure a PENDING payment exists for the employer so /checkout/[id] renders cleanly without 404.
  const paymentsRes = await fetch(`${E2E_API_URL}/api/employer/payments`, {
    headers: { Authorization: `Bearer ${employerAuth.access_token}` },
  });
  const existingPayments = (await paymentsRes.json()) as Array<{ id: string; status: string }>;
  let paymentId = existingPayments.find((p) => p.status === 'PENDING')?.id;

  if (!paymentId) {
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminAuth.access_token}`,
    };
    const plansRes = await fetch(`${E2E_API_URL}/api/admin/plans`, { headers: adminHeaders });
    const plans = (await plansRes.json()) as Array<{ id: string; code: string; is_active: boolean }>;
    let paidPlan = plans.find((p) => p.code !== 'FREE' && p.is_active);
    let createdOrReactivatedPlanId: string | null = null;

    if (!paidPlan) {
      const existingE2ePlan = plans.find((p) => p.code === 'E2E_SMOKE_PLAN');
      if (existingE2ePlan) {
        await fetch(`${E2E_API_URL}/api/admin/plans/${encodeURIComponent(existingE2ePlan.id)}`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ is_active: true }),
        });
        paidPlan = existingE2ePlan;
        createdOrReactivatedPlanId = existingE2ePlan.id;
      } else {
        const createPlanRes = await fetch(`${E2E_API_URL}/api/admin/plans`, {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            code: 'E2E_SMOKE_PLAN',
            name: 'Gói E2E Smoke',
            post_limit: 10,
            price: 99000,
            duration_days: 30,
            description: 'Temporary plan for smoke test checkout',
            is_active: true,
          }),
        });
        if (createPlanRes.ok) {
          paidPlan = (await createPlanRes.json()) as { id: string; code: string; is_active: boolean };
          createdOrReactivatedPlanId = paidPlan.id;
        } else {
          // Another worker may have just created E2E_SMOKE_PLAN concurrently.
          const retryRes = await fetch(`${E2E_API_URL}/api/admin/plans`, { headers: adminHeaders });
          const retryPlans = (await retryRes.json()) as Array<{
            id: string;
            code: string;
            is_active: boolean;
          }>;
          paidPlan = retryPlans.find(
            (p) => p.code === 'E2E_SMOKE_PLAN' || (p.code !== 'FREE' && p.is_active),
          );
        }
      }
    }

    if (paidPlan) {
      const checkoutRes = await fetch(`${E2E_API_URL}/api/employer/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${employerAuth.access_token}`,
        },
        body: JSON.stringify({ plan_id: paidPlan.id }),
      });
      if (checkoutRes.ok) {
        const checkout = (await checkoutRes.json()) as { id: string };
        paymentId = checkout.id;
      }
    }

    if (createdOrReactivatedPlanId) {
      await fetch(`${E2E_API_URL}/api/admin/plans/${encodeURIComponent(createdOrReactivatedPlanId)}`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ is_active: false }),
      });
    }
  }

  return {
    employerId: employerAuth.user_id,
    studentId: studentUser.id,
    studentName: studentUser.name,
    paymentId,
  };
}

test.describe('Smoke: Public pages', () => {
  const publicRoutes: Array<{ path: string; heading: string | RegExp; level?: 1 | 2 }> = [
    { path: '/', heading: /Đi làm thêm/, level: 1 },
    { path: '/login', heading: 'Chào mừng trở lại', level: 1 },
    { path: '/register', heading: 'Tạo tài khoản', level: 1 },
    { path: '/forgot-password', heading: 'Quên mật khẩu', level: 1 },
    { path: '/pricing', heading: 'Bảng giá đăng ca', level: 1 },
    { path: '/support', heading: 'Hỗ trợ EduShift', level: 1 },
    { path: '/terms', heading: 'Điều khoản sử dụng', level: 1 },
    { path: '/privacy', heading: 'Chính sách quyền riêng tư', level: 1 },
  ];

  for (const route of publicRoutes) {
    test(`loads ${route.path}`, async ({ page }) => {
      await verifyPage(page, route.path, route.heading, { headingLevel: route.level });
    });
  }
});

test.describe('Smoke: Student pages', () => {
  // Own shift: students only see shifts that have not started, and seeded ones go stale.
  const shiftTitle = uniquePrefix('smoke');
  let employer: Awaited<ReturnType<typeof createVerifiedEmployerViaApi>>;
  let shiftId = '';

  test.beforeAll(async () => {
    employer = await createVerifiedEmployerViaApi(uniquePrefix('smoke-emp'));
    shiftId = await createShiftViaApi(employer.token, shiftTitle);
  });

  test.afterAll(async () => {
    if (shiftId) await closeShiftViaApi(employer.token, shiftId);
    if (employer?.id) await softDeleteUserViaApi(employer.id);
  });

  test('loads all student routes cleanly', async ({ browser }, testInfo) => {
    const viewport = testInfo.project.use.viewport;
    const ids = await getDynamicIds();
    const context = await newRoleContext(browser, 'STUDENT', viewport);
    try {
      await verifyRouteInContext(context, '/student', 'Chọn ca vừa lịch học của bạn', { headingLevel: 1 });
      await verifyRouteInContext(context, '/student/shifts', 'Ca làm phù hợp', { headingLevel: 1 });
      await verifyRouteInContext(context, `/student/shifts/${shiftId}`, shiftTitle, {
        headingLevel: 1,
      });
      await verifyRouteInContext(context, '/student/applications', 'Ca của tôi', { headingLevel: 1 });
      await verifyRouteInContext(context, '/student/following', 'Doanh nghiệp đã theo dõi', {
        headingLevel: 1,
      });
      await verifyRouteInContext(context, '/student/schedule', 'Lịch học & lịch rảnh', { headingLevel: 1 });
      await verifyRouteInContext(context, '/notifications', 'Thông báo', { headingLevel: 1 });
      await verifyRouteInContext(context, '/profile', 'Hồ sơ cá nhân', { headingLevel: 1 });
      await verifyRouteInContext(context, `/profiles/employer/${ids.employerId}`, 'Green Coffee', {
        headingLevel: 1,
      });
    } finally {
      await context.close();
    }
  });
});

test.describe('Smoke: Employer pages', () => {
  test('loads all employer routes cleanly', async ({ browser }, testInfo) => {
    const viewport = testInfo.project.use.viewport;
    const ids = await getDynamicIds();
    const context = await newRoleContext(browser, 'EMPLOYER', viewport);
    try {
      await verifyRouteInContext(context, '/dashboard', /Xin chào/, { headingLevel: 1 });
      await verifyRouteInContext(context, '/shifts', 'Ca làm việc', { headingLevel: 1 });
      await verifyRouteInContext(context, '/shifts/new', 'Đăng ca làm việc', { headingLevel: 1 });
      await verifyRouteInContext(context, '/payments', 'Lịch sử thanh toán', { headingLevel: 1 });
      await verifyRouteInContext(context, '/wallet', 'Số dư tài khoản', { headingLevel: 1 });
      await verifyRouteInContext(context, '/candidates', 'Ứng viên phù hợp', { headingLevel: 1 });
      await verifyRouteInContext(context, '/notifications', 'Thông báo', { headingLevel: 1 });
      await verifyRouteInContext(context, '/profile', 'Hồ sơ cá nhân', { headingLevel: 1 });
      // Signed-in pricing once failed hydration because it read localStorage during render.
      await verifyRouteInContext(context, '/pricing', 'Bảng giá đăng ca', { headingLevel: 1 });
      await verifyRouteInContext(context, `/profiles/student/${ids.studentId}`, ids.studentName, {
        headingLevel: 1,
      });
      if (!ids.paymentId) {
        throw new Error('Could not obtain a mock paymentId for /checkout/[id] smoke check');
      }
      await verifyRouteInContext(context, `/checkout/${ids.paymentId}`, 'Cổng thanh toán', {
        headingLevel: 1,
      });
    } finally {
      await context.close();
    }
  });
});

test.describe('Smoke: Admin pages', () => {
  test('loads all admin routes cleanly', async ({ browser }, testInfo) => {
    const viewport = testInfo.project.use.viewport;
    const context = await newRoleContext(browser, 'ADMIN', viewport);
    try {
      await verifyRouteInContext(context, '/admin', 'Tổng quan nền tảng', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/users', 'Tài khoản hệ thống', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/plans', 'Gói đăng ca', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/revenue', 'Doanh thu', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/wallets', 'Số dư doanh nghiệp', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/payments', 'Giao dịch', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/shifts', 'Toàn bộ ca làm việc', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/notifications', 'Cấu hình thông báo', { headingLevel: 1 });
      await verifyRouteInContext(context, '/admin/settings', 'Cấu hình hệ thống', { headingLevel: 1 });
      await verifyRouteInContext(context, '/notifications', 'Thông báo', { headingLevel: 1 });
    } finally {
      await context.close();
    }
  });
});

test.describe('Smoke: Role access control', () => {
  test('unauthenticated users are redirected to /login from protected routes', async ({ page }) => {
    for (const path of ['/student', '/dashboard', '/admin', '/shifts', '/profile', '/notifications']) {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/login\?next=/);
    }
  });

  const wrongRoleCases: Array<{ role: Role; blockedPaths: string[]; expectedHome: RegExp }> = [
    {
      role: 'STUDENT',
      blockedPaths: [
        '/dashboard',
        '/shifts',
        '/shifts/new',
        '/candidates',
        '/wallet',
        '/admin',
        '/admin/users',
      ],
      expectedHome: /\/student$/,
    },
    {
      role: 'EMPLOYER',
      blockedPaths: [
        '/student',
        '/student/shifts',
        '/student/schedule',
        '/student/following',
        '/admin',
        '/admin/plans',
        '/admin/revenue',
        '/admin/wallets',
      ],
      expectedHome: /\/dashboard$/,
    },
    {
      role: 'ADMIN',
      blockedPaths: ['/student', '/dashboard', '/shifts', '/profile', '/wallet'],
      expectedHome: /\/admin$/,
    },
  ];

  for (const item of wrongRoleCases) {
    test(`${item.role} is redirected away from forbidden routes`, async ({ browser }, testInfo) => {
      const context = await newRoleContext(browser, item.role, testInfo.project.use.viewport);
      const page = await context.newPage();
      try {
        for (const blockedPath of item.blockedPaths) {
          await page.goto(blockedPath, { waitUntil: 'load' });
          await expect(page).toHaveURL(item.expectedHome);
        }
      } finally {
        await context.close();
      }
    });
  }
});
