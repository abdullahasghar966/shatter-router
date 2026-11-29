import type { Page } from '@playwright/test';
import { APPS } from '../../playwright.config';
import { expect, test } from '../fixtures';
import {
  clearLifecycleEvents,
  FULL_EFFECT,
  hookState,
  lifecycleEvents,
  waitForIdle,
} from '../hook';
import { waitForShatterReady } from '../seam';

/**
 * Live stages (ADR-067): the Library's card art breaks in place on a resting
 * pointer, and the home page's specimen strip breaks on scroll and on press.
 */

const BASE = APPS.docs;
const QUERY = 'debug&budget=5000&seed=7';

/**
 * Waits until React has hydrated the stages: the click and pointer handlers are
 * attached only then. The runtime's ready flag can come first, on a slow runner.
 */
async function waitForHydration(page: Page, selector: string): Promise<void> {
  // Next prefetches and loads the page's chunks after the first paint: let them settle.
  await page.waitForLoadState('networkidle');
  await expect
    .poll(() =>
      page.evaluate(
        (sel) =>
          [...document.querySelectorAll<HTMLElement>(sel)].every((el) =>
            Object.keys(el).some((key) => key.startsWith('__reactProps')),
          ),
        selector,
      ),
    )
    .toBe(true);
}

async function centreOf(
  page: Page,
  selector: string,
  index = 0,
): Promise<{ x: number; y: number }> {
  const target = page.locator(selector).nth(index);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Scrolls so the specimen section is at `progress` (0..1) through its pinned range. */
async function scrollSpecimens(page: Page, progress: number): Promise<void> {
  await page.evaluate((p) => {
    const section = document.querySelector<HTMLElement>('.specimen-section');
    const pin = document.querySelector<HTMLElement>('.specimen-pin');
    if (!section || !pin) throw new Error('no specimen section');
    const top = Math.round(section.getBoundingClientRect().top + window.scrollY);
    const range = Math.round(section.offsetHeight - pin.offsetHeight);
    window.scrollTo(0, top + Math.round(p * range));
  }, progress);
}

function featuredClip(page: Page): Promise<string> {
  return page.evaluate(
    () => document.querySelector<HTMLElement>('.specimen.featured')?.style.clipPath ?? '',
  );
}

test.describe('Library: live card stages (ADR-067)', () => {
  test('resting the pointer on a card breaks its art in place, and nothing navigates', async ({
    page,
  }) => {
    await page.goto(`${BASE}/effects?${QUERY}`);
    await waitForShatterReady(page);
    await waitForHydration(page, '.card-art');
    await clearLifecycleEvents(page);
    const { x, y } = await centreOf(page, '.card-art');
    await page.mouse.move(x, y);
    await expect.poll(() => lifecycleEvents(page), { timeout: 15_000 }).toEqual(FULL_EFFECT);
    await waitForIdle(page, 15_000);
    expect(new URL(page.url()).pathname).toBe('/effects');
    expect((await hookState(page)).textures).toBe(0);
  });

  test('a pointer that only passes over a card does not break it', async ({ page }) => {
    await page.goto(`${BASE}/effects?${QUERY}`);
    await waitForShatterReady(page);
    await waitForHydration(page, '.card-art');
    await clearLifecycleEvents(page);
    // When the pointer actually entered and left, as the page saw it: a slow
    // runner can deliver the leave later than the test asked for.
    await page.evaluate(() => {
      const art = document.querySelector('.card-art');
      const w = window as unknown as { __dwell: { enter: number; leave: number } };
      w.__dwell = { enter: -1, leave: -1 };
      art?.addEventListener('pointerenter', () => (w.__dwell.enter = performance.now()));
      art?.addEventListener('pointerleave', () => (w.__dwell.leave = performance.now()));
    });
    const { x, y } = await centreOf(page, '.card-art');
    await page.mouse.move(x, y);
    await page.waitForTimeout(150);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1500);
    const dwell = await page.evaluate(() => {
      const d = (window as unknown as { __dwell: { enter: number; leave: number } }).__dwell;
      return d.leave - d.enter;
    });
    // The rule: a pointer that leaves before the 600 ms hold never breaks the card.
    test.skip(dwell >= 550, `the runner delivered the leave after ${String(Math.round(dwell))} ms`);
    expect(await lifecycleEvents(page)).toEqual([]);
  });

  test('a resting pointer breaks the card once per visit', async ({ page }) => {
    await page.goto(`${BASE}/effects?${QUERY}`);
    await waitForShatterReady(page);
    await waitForHydration(page, '.card-art');
    await clearLifecycleEvents(page);
    const { x, y } = await centreOf(page, '.card-art');
    await page.mouse.move(x, y);
    await expect.poll(() => lifecycleEvents(page), { timeout: 15_000 }).toEqual(FULL_EFFECT);
    await waitForIdle(page, 15_000);
    // The pointer stays on the card: the stage does not break again.
    await page.waitForTimeout(2000);
    const starts = (await lifecycleEvents(page)).filter((event) => event === 'start');
    expect(starts).toHaveLength(1);
  });
});

test.describe('Home: specimen strip (ADR-067)', () => {
  test('the featured specimen breaks as its section scrolls, and is whole at the top', async ({
    page,
  }) => {
    await page.goto(`${BASE}/?${QUERY}`);
    await waitForShatterReady(page);
    await scrollSpecimens(page, 0);
    await page.waitForTimeout(300);
    expect(await featuredClip(page)).toBe('');
    await scrollSpecimens(page, 1);
    await expect.poll(() => featuredClip(page)).toBe('inset(100%)');
    // Still in the accessibility tree: the break hides it, it does not remove it.
    await expect(page.getByRole('heading', { name: 'Shatter', exact: true })).toHaveCount(1);
  });

  test('pressing a specimen breaks it in place and nothing navigates', async ({ page }) => {
    await page.goto(`${BASE}/?${QUERY}`);
    await waitForShatterReady(page);
    await waitForHydration(page, '.specimen');
    // Scroll to the strip first, as a visitor does: a click that scrolls the page
    // itself races the featured piece's scroll break (WebKit).
    const melt = page.getByRole('button', { name: /Melt/ });
    await melt.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await clearLifecycleEvents(page);
    await melt.click();
    await expect.poll(() => lifecycleEvents(page), { timeout: 15_000 }).toEqual(FULL_EFFECT);
    await waitForIdle(page, 15_000);
    expect(new URL(page.url()).pathname).toBe('/');
    expect((await hookState(page)).textures).toBe(0);
  });

  test('a specimen breaks from the keyboard', async ({ page }) => {
    await page.goto(`${BASE}/?${QUERY}`);
    await waitForShatterReady(page);
    await waitForHydration(page, '.specimen');
    await clearLifecycleEvents(page);
    await page.getByRole('button', { name: /Ripple/ }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => lifecycleEvents(page), { timeout: 15_000 }).toEqual(FULL_EFFECT);
    await waitForIdle(page, 15_000);
  });
});

test.describe('Library: clicks during a preview (ADR-068)', () => {
  test('a click on a card while its preview runs follows the card link', async ({ page }) => {
    await page.goto(`${BASE}/effects?${QUERY}`);
    await waitForShatterReady(page);
    const { x, y } = await centreOf(page, '.card-art');
    await page.mouse.move(x, y);
    // The hold is 600 ms and the capture follows: wait until the preview's overlay
    // is on screen, so the click lands on a running preview (on Firefox the capture
    // can start between a click's press and release).
    await expect
      .poll(() => page.evaluate(() => document.querySelector(':popover-open') !== null))
      .toBe(true);
    await page.mouse.click(x, y);
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/effects\/[a-z-]+$/);
  });
});

test.describe('Library: a click on the card always navigates (regression)', () => {
  test('a click on the art navigates even when the capture is slow', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'CPU throttling is a Chromium (CDP) setting');
    const cdp = await page.context().newCDPSession(page);
    await page.goto(`${BASE}/effects?${QUERY}`);
    await waitForShatterReady(page);
    await waitForHydration(page, '.card-art');
    // Slow the page so a capture takes longer than the hover hold.
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const { x, y } = await centreOf(page, '.card-art');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.up();
    await expect
      .poll(() => new URL(page.url()).pathname, { timeout: 20_000 })
      .toMatch(/^\/effects\/[a-z-]+$/);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  });
});
