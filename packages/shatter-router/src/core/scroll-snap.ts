/**
 * Scroll positions as the browser draws them (ADR-049). Firefox keeps fractional
 * scroll offsets but paints the scrolled content at the whole device pixel below,
 * so a page at 240.5 must be drawn, captured and laid out at 240.
 */

/**
 * How far a scrolled page is drawn shifted (ADR-049): the scroll amount
 * rounded down to whole device pixels. Firefox keeps fractional scroll
 * positions (`scrollY` 240.75) but paints the page shifted by the whole
 * device pixels below it, so every element keeps its own sub-pixel rounding
 * (measured in CI by e2e/vanilla/scroll-snap.spec.ts: rounding down matched
 * the live page exactly at .25, .5 and .75; rounding to nearest did not).
 * Shifting the copy by the exact fraction instead rounds each line of text on
 * its own, and some land a pixel off. Chromium and WebKit report whole pixels.
 */
export function snapScroll(scroll: number, devicePixelRatio: number): number {
  const ratio = devicePixelRatio > 0 ? devicePixelRatio : 1;
  // The epsilon keeps 480.99999999 (float noise for 481) from rounding down to 480.
  const sign = scroll < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(scroll) * ratio + 1e-6)) / ratio;
}

/**
 * Moves a page scrolled to a fractional offset to the whole device pixel
 * below (ADR-049). Firefox keeps fractional scroll positions and then draws
 * the scrolled content at the whole pixel below but fixed and sticky
 * elements at other sub-pixel positions (CI: `scroll-snap.spec.ts`), so no
 * copy shifted by any one amount matches it. At a whole-pixel offset the
 * page and its copy match exactly. The content does not move (it is already
 * drawn there); only fixed and sticky elements settle by under a pixel.
 * Chromium and WebKit already scroll by whole pixels: nothing happens there.
 */
export function settleScroll(win: Window): void {
  const ratio = win.devicePixelRatio;
  const x = snapScroll(win.scrollX, ratio);
  const y = snapScroll(win.scrollY, ratio);
  if (x !== win.scrollX || y !== win.scrollY) {
    win.scrollTo({ left: x, top: y, behavior: 'instant' });
  }
}

/**
 * Snaps the page to the whole device pixel below once the browser has drawn the
 * scroll (the next frame after a scroll event). The live page then already shows
 * what the capture will draw, so a transition does not move the page under the
 * visitor (the capture used to do this, after the frame they had seen). No
 * capture is involved. Returns the function that removes the listener.
 */
export function armScrollSnap(win: Window): () => void {
  // Snaps only once the scroll has finished: `scrollend` where the browser has it.
  // A frame in which a smooth scroll pauses is not the end of the scroll, so the
  // frame-based check that stood in for it cut animations short (CI, Firefox).
  if ('onscrollend' in (win as object)) {
    const onEnd = (): void => {
      settleScroll(win);
    };
    win.addEventListener('scrollend', onEnd);
    return () => {
      win.removeEventListener('scrollend', onEnd);
    };
  }
  let timer = 0;
  const onScroll = (): void => {
    win.clearTimeout(timer);
    timer = win.setTimeout(() => {
      settleScroll(win);
    }, SCROLL_QUIET_MS);
  };
  win.addEventListener('scroll', onScroll, { passive: true });
  return () => {
    win.clearTimeout(timer);
    win.removeEventListener('scroll', onScroll);
  };
}

/** Quiet time after the last scroll event before the page is snapped, where `scrollend` is missing. */
const SCROLL_QUIET_MS = 120;
