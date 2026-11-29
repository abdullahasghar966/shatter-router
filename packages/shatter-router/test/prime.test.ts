import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Shatter, ShatterOptions } from '../src/core/types';
import { createShatterWith } from '../src/runtime/index';
import { FakeWorld, flush } from './helpers/fakes';

/** The priming capture once the page has been idle (ADR-043, ADR-071). */

const instances: Shatter[] = [];

function create(world: FakeWorld, options: ShatterOptions = {}): Shatter {
  const shatter = createShatterWith({ precapture: false, ...options }, world.deps);
  instances.push(shatter);
  return shatter;
}

const captures = (world: FakeWorld): number => world.calls.filter((c) => c === 'capture').length;

function move(): void {
  window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
}

/** Longer than the priming delay (2.5 s): the page has been idle that long. */
async function idle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 2700));
  await flush(5);
}

afterEach(() => {
  for (const shatter of instances.splice(0)) shatter.destroy();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('priming capture', () => {
  it('runs one throwaway capture once the page is idle, not on the first move, and frees it', async () => {
    const world = new FakeWorld();
    create(world);
    move();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(captures(world)).toBe(0);
    await vi.waitFor(
      () => {
        expect(captures(world)).toBe(1);
      },
      { timeout: 5000 },
    );
    await flush(5);
    expect(world.snapshots[0]?.dispose.mock.calls.length).toBe(1);
    move();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(captures(world)).toBe(1);
  });

  it('is not needed once a transition has captured', async () => {
    const world = new FakeWorld();
    const shatter = create(world);
    await shatter.transition({ commit: () => undefined });
    expect(captures(world)).toBe(1);
    await idle();
    expect(captures(world)).toBe(1);
  });

  it('is skipped when reduced motion means no effect will play', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const world = new FakeWorld();
    create(world);
    await idle();
    expect(captures(world)).toBe(0);
  });

  it('stops when the instance is destroyed before the page is idle', async () => {
    const world = new FakeWorld();
    const shatter = create(world);
    shatter.destroy();
    await idle();
    expect(captures(world)).toBe(0);
  });
});
