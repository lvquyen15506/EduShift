import { E2E_MAILPIT_URL } from './env';

interface MailpitAddress {
  Address: string;
  Name?: string;
}

interface MailpitSummary {
  ID: string;
  To?: MailpitAddress[];
  Subject?: string;
  Created?: string;
}

interface MailpitMessagesResponse {
  messages?: MailpitSummary[];
}

interface MailpitDetailResponse {
  ID: string;
  Text?: string;
  HTML?: string;
  Subject?: string;
}

export async function waitForOtpCode(
  recipientEmail: string,
  options: { timeoutMs?: number; pollMs?: number; afterMs?: number } = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const pollMs = options.pollMs ?? 500;
  const afterMs = options.afterMs ?? 0;
  const target = recipientEmail.trim().toLowerCase();
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const res = await fetch(`${E2E_MAILPIT_URL}/api/v1/messages`);
    if (res.ok) {
      const data = (await res.json()) as MailpitMessagesResponse;
      const messages = data.messages ?? [];
      for (const msg of messages) {
        const createdMs = msg.Created ? Date.parse(msg.Created) : 0;
        if (afterMs && createdMs && createdMs < afterMs - 2000) {
          continue;
        }
        const matchesRecipient = (msg.To ?? []).some(
          (addr) => addr.Address.trim().toLowerCase() === target,
        );
        if (!matchesRecipient) {
          continue;
        }
        const detailRes = await fetch(`${E2E_MAILPIT_URL}/api/v1/message/${encodeURIComponent(msg.ID)}`);
        if (!detailRes.ok) {
          continue;
        }
        const detail = (await detailRes.json()) as MailpitDetailResponse;
        const text = detail.Text || '';
        const match = text.match(/^\s*(\d{6})\s*$/m) || text.match(/\b(\d{6})\b/);
        if (match) {
          return match[1];
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }

  throw new Error(`Timed out waiting for OTP email to ${recipientEmail} in Mailpit (${E2E_MAILPIT_URL})`);
}
