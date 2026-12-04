import { expect, type Page } from '@playwright/test';

export interface ErrorCollector {
  errors: string[];
  assertNoErrors: (contextLabel?: string) => void;
  clear: () => void;
}

export function attachErrorListeners(page: Page): ErrorCollector {
  const errors: string[] = [];

  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });

  return {
    errors,
    assertNoErrors(contextLabel?: string) {
      const prefix = contextLabel ? `[${contextLabel}] ` : '';
      expect(errors, `${prefix}Unexpected browser/console errors:\n${errors.join('\n')}`).toEqual([]);
    },
    clear() {
      errors.length = 0;
    },
  };
}

export async function assertNoHorizontalOverflow(page: Page, contextLabel?: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const prefix = contextLabel ? `[${contextLabel}] ` : '';
  expect(
    metrics.scrollWidth,
    `${prefix}Horizontal overflow detected: scrollWidth=${metrics.scrollWidth} > innerWidth + 1 (${metrics.innerWidth + 1})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}
