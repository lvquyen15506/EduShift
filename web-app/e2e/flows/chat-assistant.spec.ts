import { expect, test } from '@playwright/test';
import { newRoleContext } from '../helpers/auth';

test.describe('Flow: assistant chat', () => {
  test('a guest gets guest wording, suggestions and an answer they can act on', async ({ browser }) => {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto('/', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Mở trợ lý EduShift' }).click();
      const panel = page.getByRole('region', { name: 'Trợ lý EduShift' });
      await expect(panel.getByText('Tư vấn EduShift')).toBeVisible();
      await expect(panel.getByText(/lịch học và ca đã nhận/)).toHaveCount(0);
      const suggestions = panel
        .getByRole('group', { name: 'Câu hỏi gợi ý' })
        .or(panel.locator('.chat-suggestions'));
      await expect(suggestions.getByRole('button')).toHaveCount(4);
      await suggestions.getByRole('button', { name: 'Đăng ký tài khoản thế nào?' }).click();
      const answer = panel.locator('.chat-message.assistant .chat-answer').last();
      await expect(answer).toContainText('OTP');
      // Links in answers are real links that take you there and close the chat.
      await answer.getByRole('link', { name: 'Đăng ký' }).click();
      await expect(page).toHaveURL(/\/register$/);
      await expect(page.getByRole('region', { name: 'Trợ lý EduShift' })).toHaveCount(0);
    } finally {
      await context.close();
    }
  });

  test('a business is answered with its own posts left; out-of-scope is declined', async ({ browser }) => {
    const context = await newRoleContext(browser, 'EMPLOYER');
    try {
      const page = await context.newPage();
      await page.goto('/dashboard', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Mở trợ lý EduShift' }).click();
      const panel = page.getByRole('region', { name: 'Trợ lý EduShift' });
      await expect(panel.getByText('Trợ lý tuyển dụng')).toBeVisible();
      // The shared test account may already have a conversation, so type rather than rely on suggestions.
      await panel.getByLabel('Nội dung tin nhắn').fill('Mình còn mấy lượt đăng ca?');
      await panel.getByRole('button', { name: 'Gửi tin nhắn' }).click();
      const answer = panel.locator('.chat-message.assistant .chat-answer').last();
      await expect(answer).toContainText(/còn (\d+|không giới hạn) lượt/);
      await expect(answer.getByRole('link', { name: 'Bảng giá' })).toHaveAttribute('href', '/pricing');
      await panel.getByLabel('Nội dung tin nhắn').fill('Viết cho tôi bài văn tả mẹ');
      await panel.getByRole('button', { name: 'Gửi tin nhắn' }).click();
      await expect(panel.locator('.chat-message.assistant .chat-answer').last()).toContainText(
        'chỉ trả lời về EduShift',
      );
      // Clearing asks in the site's own dialog, and Huỷ keeps the conversation.
      const sent = await panel.locator('.chat-message.user').count();
      await panel.getByRole('button', { name: 'Xoá cuộc trò chuyện' }).click();
      await page.getByRole('button', { name: 'Huỷ' }).click();
      await expect(panel.locator('.chat-message.user')).toHaveCount(sent);
    } finally {
      await context.close();
    }
  });

  test('an admin sees admin wording and the AI provider tab', async ({ browser }) => {
    const context = await newRoleContext(browser, 'ADMIN');
    try {
      const page = await context.newPage();
      await page.goto('/admin/settings', { waitUntil: 'networkidle' });
      await page.getByRole('tab', { name: 'Trợ lý AI' }).click();
      await expect(page.getByText(/thử lần lượt từng nhà cung cấp/)).toBeVisible();
      await page.getByRole('button', { name: 'Mở trợ lý EduShift' }).click();
      await expect(
        page.getByRole('region', { name: 'Trợ lý EduShift' }).getByText('Trợ lý quản trị'),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('on a phone the chat fills the screen and closing does not open the account menu', async ({
    browser,
  }) => {
    const context = await newRoleContext(browser, 'STUDENT', { width: 390, height: 844 });
    try {
      const page = await context.newPage();
      await page.goto('/student', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Mở trợ lý EduShift' }).click();
      const panel = page.getByRole('region', { name: 'Trợ lý EduShift' });
      const box = await panel.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(389);
      expect(box?.y).toBeLessThanOrEqual(1);
      await panel.getByRole('button', { name: 'Đóng trợ lý' }).filter({ visible: true }).click();
      await expect(page.getByRole('region', { name: 'Trợ lý EduShift' })).toHaveCount(0);
      await page.waitForTimeout(400);
      await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeHidden();
    } finally {
      await context.close();
    }
  });
});
