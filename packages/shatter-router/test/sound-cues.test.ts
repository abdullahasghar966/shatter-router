import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../src/sound/index';

/**
 * Each effect plays its own cue (no two share a pattern). The audio calls are
 * recorded instead of played: the test checks which cue each effect triggers.
 */
function recorder(motion: string, reverse = false): string[] {
  const calls: string[] = [];
  const engine = Object.create(SoundEngine.prototype) as Record<string, unknown>;
  engine['context'] = { currentTime: 0, state: 'running' };
  engine['random'] = () => 0.5;
  for (const name of ['noiseHit', 'ping', 'thump', 'sweep', 'blip', 'drop']) {
    engine[name] = (...args: unknown[]) => {
      calls.push(`${name}:${args.length}`);
    };
  }
  (engine as unknown as SoundEngine).play({
    motion,
    material: 'glass',
    crackMs: 0,
    durationMs: 1000,
    shardCount: 90,
    intensity: 0.5,
    reverse,
    pan: 0,
  });
  return calls;
}

describe('sound cues per effect', () => {
  const motions = ['shatter', 'crumble', 'rain', 'domino', 'assemble'];
  it('gives each of these effects a pattern of its own', () => {
    const patterns = motions.map((m) => recorder(m).join(','));
    expect(new Set(patterns).size).toBe(motions.length);
  });
  it('plays assemble as the pieces gathering, like its reverse', () => {
    expect(recorder('assemble').join(',')).toBe(recorder('shatter', true).join(','));
  });
});
