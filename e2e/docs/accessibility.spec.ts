import AxeBuilder from '@axe-core/playwright';
import { APPS } from '../../playwright.config';
import { expect, test } from '../fixtures';

/** Accessibility (Milestone 21): axe, WCAG 2.2 A and AA, on every public page. */

const BASE = APPS.docs;

const PAGES = [
  '/',
  '/effects',
  '/effects/shatter',
  '/playground',
  '/benchmark',
  '/docs/getting-started',
  '/docs/api',
  '/docs/custom-effects',
  '/docs/performance',
  '/docs/csp',
  '/docs/browser-support',
  '/docs/accessibility',
  '/docs/troubleshooting',
  '/docs/changelog',
];

for (const path of PAGES) {
  test(`axe finds no WCAG A/AA violations on ${path}`, async ({ page }) => {
    await page.goto(`${BASE}${path}`);
    // Public pages carry no debug hook: wait for the network to settle instead.
    await page.waitForLoadState('networkidle');
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const summary = results.violations.map(
      (v) => `${v.id} (${v.impact ?? 'n/a'}): ${v.nodes.length} node(s) — ${v.help}`,
    );
    expect(summary, summary.join('\n')).toEqual([]);
  });
}
