import { expect, test } from '@playwright/test';
import {
  apiLogin,
  closeShiftViaApi,
  createShiftViaApi,
  createPlanViaAdminApi,
  createVerifiedEmployerViaApi,
  deactivatePlanViaAdminApi,
  softDeleteUserViaApi,
} from '../helpers/api';
import { loginViaUi } from '../helpers/auth';
import { uniquePrefix } from '../helpers/env';
import { createShiftViaUi, stubExternalGeocoding } from '../helpers/shifts';

// Requires the API to run with PAYMENTS_MODE=mock.
test.describe('Flow: mock payment unlocks posting', () => {
  test('employer out of free posts buys a plan with the mock gateway and can post again', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await stubExternalGeocoding(page);
    const prefix = uniquePrefix('mockpay');
    const shiftIds: string[] = [];
    let employerId = '';
    let token = '';
    let planId = '';
    try {
      // A fresh database (CI) has only the free plan, so the test brings its own paid plan.
      const plan = await createPlanViaAdminApi(prefix);
      planId = plan.id;
      const employer = await createVerifiedEmployerViaApi(prefix);
      employerId = employer.id;
      token = employer.token;
      for (let i = 1; i <= 5; i += 1) {
        shiftIds.push(await createShiftViaApi(token, `${prefix}-free-${i}`));
      }

      await loginViaUi(page, employer.email, employer.password);
      await page.goto('/pricing', { waitUntil: 'networkidle' });
      await page
        .locator('.pricing-card', { hasText: plan.name })
        .getByRole('button', { name: /Mua gói ngay/i })
        .click();

      await expect(page).toHaveURL(/\/checkout\//);
      await expect(page.getByText('Thanh toán thử nghiệm – không trừ tiền')).toBeVisible();
      await expect(page.getByText(/Mã đơn hàng:/)).toBeVisible();
      await page.getByRole('button', { name: 'Thanh toán thành công' }).click();
      await expect(page.locator('.ant-result-title')).toHaveText('Thanh toán thành công');

      expect((await apiLogin(employer.email, employer.password)).access_token).toBeTruthy();
      shiftIds.push(await createShiftViaUi(page, { title: `${prefix}-paid-1` }));
    } finally {
      if (token) {
        for (const id of shiftIds) await closeShiftViaApi(token, id);
      }
      if (employerId) await softDeleteUserViaApi(employerId);
      if (planId) await deactivatePlanViaAdminApi(planId);
    }
  });
});
