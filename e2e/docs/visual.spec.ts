import { expect, test } from '@playwright/test';
import { APPS } from '../../playwright.config';

/**
 * Visual regression (Milestone 21): screenshots of the stable pages in light and
 * dark. Baselines are rendered on the Linux CI runner (the `visual-baselines`
 * workflow), since font and GPU rendering differ between platforms.
 */

const BASE = APPS.docs;

// The baselines are Chromium's (Linux): the other engines are checked by the functional suites.
test.skip(({ browserName }) => browserName !== 'chromium', 'visual baselines are Chromium only');

const PAGES = ['/effects', '/docs/getting-started', '/docs/csp'];

for (const scheme of ['light', 'dark'] as const) {
  for (const path of PAGES) {
    test(`${path} looks as it did (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.goto(`${BASE}${path}`);
      await page.waitForLoadState('networkidle');
      await expect(page).toHaveScreenshot(
        `${path.replace(/\//g, '_').replace(/^_/, '') || 'home'}-${scheme}.png`,
        {
          fullPage: true,
          animations: 'disabled',
          maxDiffPixelRatio: 0.01,
        },
      );
    });
  }
}
