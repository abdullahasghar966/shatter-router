/**
 * The public effect plugin interface (master prompt, section 6).
 *
 * An effect decides how each shard moves. The engine breaks the page into
 * shards with the effect's fracture `pattern` (Voronoi `impact` by default),
 * orders them by its `stagger`, asks the effect for 8 floats of per-shard data, uploads them
 * to a float texture and runs the effect's GLSL `shardMotion` function in the
 * vertex shader for every vertex of every shard, every frame, in one draw
 * call. All built-in effects are written against this interface only.
 *
 * ## GLSL hook: `vertexChunk`
 *
 * The chunk must define:
 *
 * ```glsl
 * void shardMotion(Shard shard, inout Pose pose);
 * ```
 *
 * It runs once per vertex, during the motion phase only (the cover, fracture
 * and crack frames are drawn at the exact rest pose by the engine). `pose`
 * starts as the rest pose (`translate = vec3(0)`, `rotate = mat3(1)`,
 * `scale = 1`, `alpha = 1`). At `uTime == 0` the effect must leave layer 0 at
 * the rest pose, so the motion starts from the page itself (seam guarantee).
 *
 * ```glsl
 * struct Shard {
 *   int id;          // 0 .. shardCount-1, the index into ctx.shards
 *   int layer;       // 0: the outgoing page; 1: the incoming page (effects with layers: 2)
 *   vec2 center;     // rest position of the shard's centre, CSS px, y down
 *                    // (not "centroid": that is a reserved word in GLSL ES 3.00)
 *   vec4 a;          // floats 0..3 of this shard's ShardAttributes
 *   vec4 b;          // floats 4..7
 *   float order;     // 0 (first) .. 1 (last) by the effect's stagger: ctx.order[id]
 * };
 * struct Pose {
 *   vec3 translate;  // CSS px, added to the centre; +z points at the viewer
 *   mat3 rotate;     // linear map about the centre: a rotation, or any 3x3
 *                    // matrix (stretch, mirror); normals are multiplied by it too
 *   float scale;     // uniform scale about the centre
 *   float alpha;     // 0..1 opacity
 * };
 * ```
 *
 * Vertex attributes the chunk may read: `aPosition` (vec3, rest position in CSS
 * px; `z = 0` on the front face, `z = -thickness` on the back face), `aUv`
 * (vec2), `aNormal` (vec3: `(0,0,1)` front, `(0,0,-1)` back, `(nx,ny,0)` sides).
 *
 * Uniforms available to the chunk:
 *
 * | Uniform | Type | Meaning |
 * |---|---|---|
 * | `uTime` | float | seconds since the motion phase started (read-only) |
 * | `uDuration` | float | motion phase length in seconds |
 * | `uOrigin` | vec2 | impact point, CSS px |
 * | `uViewport` | vec2 | viewport size, CSS px |
 * | `uMaxRadius` | float | distance from the impact point to the farthest corner |
 * | `uGravity` | float | px/s², positive is down |
 * | `uImpulse` | float | px/s |
 * | `uThickness` | float | glass thickness, CSS px |
 * | `uDirection` | float | 1 for forward navigation, -1 for back |
 *
 * Helper functions: `mat3 axisAngle(vec3 axis, float angle)`, and
 * `float settle(float t, float T)`: a critically damped spring from 0 to 1 that
 * never overshoots and is exactly 1 from `T` on (`settle()` in `./spring`).
 * Positions are clamped so nothing crosses the camera's near plane.
 *
 * ## GLSL hook: `fragmentChunk` (optional)
 *
 * May define `void shardFragment(inout vec4 color);`, called for every face
 * with the premultiplied colour the engine picked (the outgoing page with the
 * crack drawn in; sides darker; back faces dimmer) before the pose's alpha is
 * applied. It may replace the colour or `discard`. Varyings: `vUv` (texture
 * coordinate), `vPos` (rest position, CSS px), `vNormal` (normal after
 * `pose.rotate`), `vFace` (1 front, -1 back, 0 side), `vLayer` (0 or 1),
 * `vAlpha`. Uniforms as above plus `sampler2D uPage` (the outgoing page) and
 * `sampler2D uIncoming` (the incoming page, effects with
 * `needsIncomingSnapshot` only). Sample pages with
 * `vec4 glassSample(sampler2D page, vec2 uv)`: `texture()` plus the chromatic
 * aberration of moving shards (exactly `texture()` at rest).
 *
 * The engine adds the glass lighting (edge rim, glint) after the hook; it is
 * exactly zero while a shard is at its rest pose and during the first frame of
 * the motion, so effects need not do anything for the seam guarantees.
 *
 * ## Effects that end on the incoming page
 *
 * With `needsIncomingSnapshot`, the engine captures the new page under the
 * overlay once it is ready and binds it as `uIncoming`. With `layers: 2` the
 * mesh is drawn twice in the same draw call (instancing): `Shard.layer` 0 and 1.
 * Such an effect must be at its final rest pose for every `uTime >= uDuration`,
 * showing the incoming page so that it tiles the viewport exactly (no lighting,
 * no offset): once `isComplete` returns true the engine draws one last frame
 * at that pose and removes the overlay on the next frame, so the last frame
 * the user sees is the live page underneath (last-frame seam guarantee).
 */

import type { Easing } from './easing';
import type { MaterialSource } from './material';
import type { Random } from './random';

export type { Random } from './random';

export interface EffectPoint {
  readonly x: number;
  readonly y: number;
}

/** One shard at rest, as handed to an effect. */
export interface ShardInfo {
  /** Index of the shard; matches `Shard.id` in GLSL. */
  readonly id: number;
  readonly centroid: EffectPoint;
  /** Area in CSS px². */
  readonly area: number;
  /** Distance from the centroid to the nearest edge, CSS px. */
  readonly inradius: number;
  /** Distance from the impact point to the centroid, CSS px. */
  readonly distance: number;
  /** Outline `[x0, y0, x1, y1, …]`, counter-clockwise on screen. */
  readonly polygon: Float64Array;
}

/** Input to `seedPoints`: where to place the Voronoi seeds. */
export interface FractureContext {
  readonly width: number;
  readonly height: number;
  readonly origin: EffectPoint;
  /** Requested shard count (already clamped). */
  readonly count: number;
  readonly random: Random;
}

/**
 * The order in which shards start (ADR-048), as `EffectContext.order`:
 * `'radial'` (default) from the impact point outward; `'linear'` across the
 * page (left to right, or along `angle` degrees, 90 = top to bottom);
 * `'spiral'` around the impact point; `'random'`; `'reading-order'` row by
 * row, left to right.
 */
export type Stagger =
  | 'radial'
  | 'linear'
  | 'spiral'
  | 'random'
  | 'reading-order'
  | { readonly type: 'linear'; readonly angle: number };

/**
 * An effect put together from parts (ADR-048), usable wherever an effect
 * name or object is: `effect: { motion: 'explode', stagger: 'linear' }`. The
 * parts load on demand.
 */
export interface EffectComposition {
  /** Name for `registerEffect`, links and the navigation memory. Default: derived from the parts. */
  readonly name?: string;
  /** How the shards move: a built-in effect name or a registered effect. */
  readonly motion: string;
  /** Fracture pattern. Default: the motion's own (`'impact'`). */
  readonly pattern?: string;
  /** What the pieces are made of (ADR-057): a built-in name or a material object. Default: the `material` option. */
  readonly material?: MaterialSource;
  /** Order in which shards start. Default: the motion's own (`'radial'`). */
  readonly stagger?: Stagger;
  readonly timing?: {
    /** Motion length in ms. Default: the motion's own. */
    readonly duration?: number;
    /** Pace of the motion (ADR-059): `'linear'` (default), `'ease-in'`, `'ease-out'`, `'ease-in-out'`. */
    readonly easing?: Easing;
  };
}

/** Everything an effect knows when it builds per-shard data and decides completion. */
export interface EffectContext {
  readonly width: number;
  readonly height: number;
  readonly origin: EffectPoint;
  readonly maxRadius: number;
  readonly shards: readonly ShardInfo[];
  /** Motion phase length in ms. */
  readonly duration: number;
  /** px/s², positive is down. */
  readonly gravity: number;
  /** px/s. */
  readonly impulse: number;
  /** Glass thickness, CSS px. */
  readonly thickness: number;
  /** Navigation direction; `uDirection` is 1 forward, -1 back. */
  readonly direction: 'forward' | 'back';
  /** Camera distance from the z = 0 plane, CSS px (for projecting positions). */
  readonly cameraZ: number;
  readonly random: Random;
  /**
   * Per shard (by index), when it starts relative to the others: 0 first, 1
   * last, from the effect's `stagger` (radial by default: the distance from
   * the impact point over `maxRadius`). Also `Shard.order` in GLSL.
   */
  readonly order: Float32Array;
}

/** Floats per shard in `ShardAttributes.data`: two vec4 (`Shard.a`, `Shard.b`). */
export const SHARD_ATTRIBUTE_FLOATS = 8;

export interface ShardAttributes {
  /** `SHARD_ATTRIBUTE_FLOATS` floats per shard, in shard order. */
  readonly data: Float32Array;
}

/** The context plus the data `shardAttributes` returned, for completion checks. */
export interface EffectState extends EffectContext {
  /** The `ShardAttributes.data` of this transition. */
  readonly attributes: Float32Array;
}

export interface ShatterEffect {
  /** Unique name, used by `effect: '<name>'` and `data-shatter-effect`. */
  readonly name: string;
  /** True when the effect also needs a capture of the incoming page (flip, assemble). */
  readonly needsIncomingSnapshot: boolean;
  /** Play crack propagation before the motion starts. */
  readonly crack: boolean;
  /** How long the crack takes to reach the farthest corner, ms (default 140). */
  readonly crackDuration?: number;
  /**
   * How many copies of the shard mesh are drawn while moving (default 1). With
   * 2, layer 0 shows the outgoing page and layer 1 the incoming page (needs
   * `needsIncomingSnapshot`); both run `shardMotion` with `Shard.layer` set.
   */
  readonly layers?: 1 | 2;
  /** Preferred motion length in ms when the user did not set `duration`. */
  readonly duration?: number;
  /**
   * The motion's own length, set on a composition that plays it at another
   * length (`timing.duration`): the motion runs its own course, scaled in time to
   * `duration`, so a slow composition is a slower motion (not a longer fade).
   */
  readonly baseDuration?: number;
  /** Fracture pattern (ADR-048). Default `'impact'`: Voronoi cells, denser near the impact. */
  readonly pattern?: string;
  /** Order in which shards start, as `EffectContext.order`. Default `'radial'`. */
  readonly stagger?: Stagger;
  /** What the pieces are made of (ADR-057). Default: the `material` option (`'glass'`). */
  readonly material?: MaterialSource;
  /** Pace of the motion (ADR-059); the engine eases the time it hands to the shader and `isComplete`. Default `'linear'`. */
  readonly easing?: Easing;
  /** Custom seed layout `[x0, y0, x1, y1, …]` for the `impact` pattern; default is impact-biased blue noise. */
  seedPoints?(ctx: FractureContext): Float32Array;
  /** Per-shard data for the vertex shader. */
  shardAttributes(ctx: EffectContext): ShardAttributes;
  /** GLSL defining `void shardMotion(Shard shard, inout Pose pose)`. */
  readonly vertexChunk: string;
  /** Optional GLSL defining `void shardFragment(inout vec4 color)`. */
  readonly fragmentChunk?: string;
  /**
   * True once the effect is finished at `t` ms into the motion phase: every
   * shard has left the viewport or is fully transparent (or, for assembling
   * effects, has settled at rest). The overlay is removed in that frame.
   */
  isComplete(t: number, state: EffectState): boolean;
}
