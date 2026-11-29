import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Shatter, ShatterOptions } from '../src/core/types';
import { createShatterWith } from '../src/runtime/index';
import { FakeWorld, flush } from './helpers/fakes';

/** The priming capture once the page has loaded (ADR-043, ADR-071). */

const instances: Shatter[] = [];

function create(world: FakeWorld, options: ShatterOptions = {}): Shatter {
  const shatter = createShatterWith({ precapture: false, ...options }, world.deps);
  instances.push(shatter);
  return shatter;
}

const captures = (world: FakeWorld): number => {
  return world.calls.filter((c) => c === 'capture').length;
};

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 60));
  await flush(5);
}

afterEach(() => {
  for (const shatter of instances.splice(0)) shatter.destroy();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('priming capture', () => {
  it('runs one throwaway capture after the page loads, with no user input, and frees it', async () => {
    const world = new FakeWorld();
    create(world);
    await vi.waitFor(
      () => {
        expect(captures(world)).toBe(1);
      },
      { timeout: 5000 },
    );
    await flush(5);
    expect(world.snapshots[0]?.dispose.mock.calls.length).toBe(1);
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    window.dispatchEvent(new Event('scroll'));
    await settle();
    expect(captures(world)).toBe(1);
  });

  it('is not repeated after a transition has captured', async () => {
    const world = new FakeWorld();
    const shatter = create(world);
    await vi.waitFor(
      () => {
        expect(captures(world)).toBe(1);
      },
      { timeout: 5000 },
    );
    await shatter.transition({ commit: () => undefined });
    const afterTransition = captures(world);
    await settle();
    expect(captures(world)).toBe(afterTransition);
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
    await settle();
    expect(captures(world)).toBe(0);
  });

  it('is cancelled when the instance is destroyed before the page is ready', async () => {
    const world = new FakeWorld();
    const shatter = create(world);
    shatter.destroy();
    await settle();
    expect(captures(world)).toBe(0);
  });
});
