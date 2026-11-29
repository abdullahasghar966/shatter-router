import type { Page } from '@playwright/test';
import { APPS } from '../../playwright.config';
import { expect, test } from '../fixtures';
import { clearLifecycleEvents, FULL_EFFECT, lifecycleEvents, waitForIdle } from '../hook';
import { waitForShatterReady } from '../seam';

/** The "Material lab" site (ADR-050): theme, materials, glass rail, interactions. */

const BASE = APPS.docs;
const QUERY = '?debug&budget=5000&seed=7';

async function root(page: Page, name: string): Promise<string | null> {
  return page.evaluate((attribute) => document.documentElement.getAttribute(attribute), name);
}

function lastMaterial(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      (window as { __SHATTER_TEST__?: { lastMaterial: string | null } }).__SHATTER_TEST__
        ?.lastMaterial ?? null,
  );
}

test.describe('docs site: Material lab', () => {
  test('a material switch plays a flip and is remembered across navigation and reload', async ({
    page,
  }) => {
    await page.goto(`${BASE}/${QUERY}`);
    await waitForShatterReady(page);
    expect(await root(page, 'data-material')).toBe('glass');
    await clearLifecycleEvents(page);
    await page.getByRole('button', { name: 'Material: obsidian' }).click();
    await expect.poll(() => lifecycleEvents(page), { timeout: 15_000 }).toEqual(FULL_EFFECT);
    await waitForIdle(page, 15_000);
    expect(await root(page, 'data-material')).toBe('obsidian');
    await expect(page.getByRole('button', { name: 'Material: obsidian' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // The flip's back face was the page in the new material.
    expect(
      await page.evaluate(
        () =>
          (window as { __SHATTER_TEST__?: { lastEffect: string | null } }).__SHATTER_TEST__
            ?.lastEffect,
      ),
    ).toBe('flip');
    // ...and the flip itself, and every transition after it, is obsidian (ADR-057).
    expect(await lastMaterial(page)).toBe('obsidian');

    await page.getByRole('link', { name: 'Docs', exact: true }).click();
    await waitForIdle(page, 15_000);
    expect(await root(page, 'data-material')).toBe('obsidian');
    expect(await lastMaterial(page)).toBe('obsidian');
    await page.reload();
    // Applied before the first paint by the inline script.
    expect(await root(page, 'data-material')).toBe('obsidian');
    // A fresh load (with the test hook) takes the stored material for its transitions.
    // Let the reloaded page's prefetches finish first: WebKit reports ones that
    // a navigation cuts short as page errors (LEARNINGS).
    await page.waitForLoadState('networkidle');
    await page.goto(`${BASE}/docs${QUERY}`);
    await waitForShatterReady(page);
    await page.getByRole('link', { name: 'Effects', exact: true }).click();
    await waitForIdle(page, 15_000);
    expect(await lastMaterial(page)).toBe('obsidian');
  });

  test('the theme toggle switches light and dark and is remembered', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(`${BASE}/${QUERY}`);
    await waitForShatterReady(page);
    const background = (): Promise<string> =>
      page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const light = await background();
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect.poll(() => root(page, 'data-theme'), { timeout: 15_000 }).toBe('dark');
    await waitForIdle(page, 15_000);
    expect(await background()).not.toBe(light);
    await page.reload();
    expect(await root(page, 'data-theme')).toBe('dark');
    await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
  });

  test('the system dark scheme is followed until the visitor picks a theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`${BASE}/`);
    expect(await root(page, 'data-theme')).toBeNull();
    const background = await page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );
    expect(background).toBe('rgb(17, 17, 15)');
  });

  test('the glass rail tracks the scroll and can be dragged; the native scrollbar is hidden', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`${BASE}/docs/api`);
    const rail = page.locator('.glass-rail');
    await expect(rail).toHaveAttribute('data-hidden', 'false');
    await expect(rail).toHaveAttribute('aria-hidden', 'true');
    const thumb = page.locator('.glass-thumb');
    const before = await thumb.boundingBox();
    // Keyboard scrolling is native and still works. The page needs the focus first:
    // a click on the heading gives the document focus (it is not a link or control).
    await page.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('End');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    await expect
      .poll(async () => (await thumb.boundingBox())?.y ?? 0)
      .toBeGreaterThan((before?.y ?? 0) + 100);
    // Let the smooth scroll reach the end before the thumb is grabbed (its place moves until then).
    await expect
      .poll(() =>
        page.evaluate(
          () => window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 2,
        ),
      )
      .toBe(true);
    // Drag the thumb back up.
    const box = await thumb.boundingBox();
    if (!box) throw new Error('no thumb');
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, 20, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(50);
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarWidth),
    ).toBe('none');
  });

  test('entrances run on the first load only; client navigations do not animate', async ({
    page,
  }) => {
    await page.goto(`${BASE}/${QUERY}`);
    await waitForShatterReady(page);
    await expect.poll(() => root(page, 'data-entered')).toBe('');
    const animation = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector('.reveal > span') ?? document.body).animationName,
    );
    expect(animation).toBe('none');
  });

  test('a press during the first-load entrance ends it at once, before any capture', async ({
    page,
  }) => {
    await page.goto(`${BASE}/`);
    // Once interactive; before that Shatter does not exist, so nothing can be
    // captured. Clear the flag so the test does not depend on the clock.
    await page.waitForFunction(() => document.documentElement.dataset.lab === 'ready');
    await page.evaluate(() => {
      document.documentElement.removeAttribute('data-entered');
    });
    await page.mouse.move(900, 300);
    await page.mouse.down();
    expect(await root(page, 'data-entered')).toBe('');
    await page.mouse.up();
  });

  test('the cursor is the library kit (ADR-060), decorative and ignored by captures', async ({
    page,
  }) => {
    await page.goto(`${BASE}/${QUERY}`);
    await waitForShatterReady(page);
    await page.mouse.move(300, 300);
    const cursor = page.locator('[data-shatter-cursor]');
    await expect(cursor).toHaveCount(1, { timeout: 10_000 });
    await expect(cursor).toHaveAttribute('data-shatter-cursor', 'ring');
    await expect(cursor).toHaveAttribute('data-shatter-ignore', '');
    await expect(cursor).toHaveAttribute('aria-hidden', 'true');
  });

  test('the sound toggle is remembered and makes transitions audible (ADR-060)', async ({
    page,
    browserName,
  }) => {
    await page.goto(`${BASE}/${QUERY}`);
    await waitForShatterReady(page);
    const toggle = page.getByRole('button', { name: 'Sound', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    // The click is the first gesture: the priming capture (ADR-043) fetches
    // the fonts to inline them, and WebKit reports fetches a reload cuts
    // short as page errors.
    await page.waitForLoadState('networkidle');
    await page.reload();
    await waitForShatterReady(page);
    await expect(page.getByRole('button', { name: 'Sound', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    if (browserName === 'chromium') {
      // Web Audio starts after the first gesture: the click itself.
      await page.getByRole('link', { name: 'Docs', exact: true }).click();
      await waitForIdle(page, 15_000);
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as { __SHATTER_TEST__?: { lastSound: string | null } }).__SHATTER_TEST__
                ?.lastSound ?? null,
          ),
        )
        .not.toBeNull();
    }
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('no cursor kit, no entrance, no card tilt', async ({ page }) => {
      await page.goto(`${BASE}/effects`);
      await page.mouse.move(400, 500);
      await page.mouse.move(420, 520);
      await page.waitForTimeout(800);
      await expect(page.locator('[data-shatter-cursor]')).toHaveCount(0);
      const card = page.locator('.card').first();
      await card.hover({ position: { x: 300, y: 40 } });
      expect(await card.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    });
  });
});
