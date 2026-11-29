# shatter-router

## 1.0.0

### Major Changes

- 2c13c46: First stable release (1.0.0). Page transitions through glass, in WebGL2, for vanilla, React, React Router and the Next.js App Router: effects as lazy plugins with a composition API, fracture patterns, motion families and materials, interaction (hover pre-crack, hold to charge, drag to tear, scroll-driven breaking), navigation memory with mirror and reverse back/forward, region transitions for single elements, sound (opt-in), and a documented, tested public API with seam tests on Chromium, Firefox and WebKit.

### Minor Changes

- 58935e7: Effects are lazy plugins: the engine core is 11.5 kB gzip (was 20 kB) and each built-in effect and the `impact` fracture pattern load on first use, prefetched for the default effect and a link's own effect. Effects can be composed from parts, `{ motion, pattern, material, stagger, timing }`, wherever an effect is accepted, and registered by name. New `stagger` orders (`'radial'`, `'linear'` with an angle, `'spiral'`, `'random'`, `'reading-order'`) reach effects as `ctx.order` and GLSL `shard.order`.
- 9f6495e: Opt-in interaction and sound, each a small lazy chunk. `interaction: true` adds a cursor kit that arms over links, press and hold to hit harder, drag across a link to tear the page along the drag, and haptic ticks on touch; requests also take `intensity` and `path`. `sound: true` plays procedural crack, break and falling sounds voiced per motion and material, only after a user gesture and never under reduced motion; `setSound()` toggles it.
- 9f6495e: Eleven new motions in four families, each loaded on first use: gravity (`crumble`, `rain`), force (`vortex`, `wind`), order (`blinds`, `domino`, `slide`, `fold`) and matter (`melt`, `ripple`, `glitch`); every one starts exactly at rest and reverses on Back. Seven materials (`glass`, `ice`, `mirror`, `obsidian`, `paper`, `metal`, `holo`) through the `material` option, `transition({ material })`, a composition's `material` or `setMaterial()`; `glassTint` now overrides the material's own tint. Compositions take `timing.easing` (`'linear'`, `'ease-in'`, `'ease-out'`, `'ease-in-out'`). The sides of pieces at rest are no longer drawn, which removes a faint web over the page during Back.
- 903402f: Navigation memory: Back plays the exact reverse of the effect that brought you to a page, from the same point, and Forward replays it (`backForward: 'mirror'`, the new default). Falling effects get a true time reverse (`'<name>:reverse'`) whose last frame is the page you return to. `TransitionRequest.replace` marks replace navigations; the React, React Router and Next adapters pass it. `explode` now starts exactly at rest.
- 69fae07: Seven new fracture patterns, each loaded on first use: `radial` (a windscreen spider web), `rings`, `triangles`, `hex`, `bricks`, `tiles` and `strips`. Pick one in a composition (`effect: { motion: 'explode', pattern: 'hex' }`) or with `ShatterEffect.pattern`. `EffectSource` is now exported (the React adapters' declarations referenced it).
- 851fd91: `shatter` and `explode` are now unmistakably different. `shatter` is a falling pane: a long visible crack, then heavy glass dropping with little outward speed. `explode` is a blast: no crack, a spider-web fracture, a white flash, a shockwave that lifts the page toward you, a short camera shake, then pieces flung at the camera. New `ShatterEffect.crackDuration`. The `radial` and `rings` patterns now put the requested number of pieces on the page.

### Patch Changes

- 9f6495e: Faster captures on pages with hidden content: elements with `display: none` (closed menus and dialogs, inactive tab panels) are left out of the page copy instead of being cloned and styled. Hidden options of a select and hidden SVG sprite sheets are kept.
- 1ca274d: Faster captures on pages with web fonts and design tokens: only the font files that can draw the page's text are inlined (subsets whose `unicode-range` the page does not use are dropped), and custom properties are no longer copied onto every element of the page copy. On the docs landing page this halves the capture time (old design: 70–91 ms → 46 ms, headless Chromium). Also fixes the first frame on Firefox at fractional scroll positions.

## 0.1.0

### Minor Changes

- First release. WebGL2 glass-shatter page transitions for single-page apps.

  - Core (`shatter-router`): `createShatter()`, `transition({ commit })`, events, link rules; 1.8 kB until first use, with the runtime, renderer and DOM capture loaded on idle.
  - Effects: `shatter`, `explode`, `implode`, `flip`, `assemble`, and a public effect interface for custom ones.
  - Adapters: `shatter-router/react`, `shatter-router/react-router` (React Router 7) and `shatter-router/next` (App Router), with back/forward and scroll restoration.
  - Optional Rapier physics (`shatter-router/rapier`), glass shading (rim light, glint, chromatic aberration, tint) and a debug panel with a seam check.
  - Fallbacks for no WebGL2, reduced motion, slow captures, strict CSP and errors: navigation always completes.
