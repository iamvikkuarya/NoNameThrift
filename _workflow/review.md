# Review: No Name Thrift prototype (Opus, 16 Dec 2026)

Verdict: **pass** (after the fixes below, which I applied directly).

## Checked
- Brief scope: one page, rail + detail, DM to order (`https://ig.me/m/noname.thrift04`, new tab), Copy code,
  sold pieces hidden (NN-024 hidden, 18 shown), `back: null` pieces get no flip button, reduced-motion fades,
  text wordmark, "Prototype" badge, noindex. Flip included per the agreed change.
- Ran the production build headless (Playwright/Chromium) at 1440x900 (mouse) and 390x844 (touch, isMobile):
  hover swing, click open/shared-element travel, flip, close and travel back, focus returned to the piece,
  scroll lock released, drag-to-scroll does not open a piece, swipe makes the middle piece face you,
  tap opens, reduced motion open/flip/close. No console errors or warnings.
- Phone swipe with 4x CPU throttle: no frames over 33 ms (CPU side only; GPU not emulated).
- `photos-original` untouched.

## Fixed (in `prototype/src`)
1. Rail.jsx, Piece: one effect re-ran on every active change for all 18 pieces, stopping and restarting
   ~54 animations per hover/swipe step. Split into three effects keyed on their own targets
   (turn+shade on `facing`, slide on `targetX`, knock on `active`). Performance fix for mid-range Android.
2. Rail.jsx, Piece: the neighbour "knock" swing was stopped mid-swing by the effect cleanup, which could
   leave a hanger frozen at a tilt (e.g. mouse leaving the rail). It now runs to rest; a newer knock replaces it.
3. Rail.jsx, useSizes: phones fire `resize` when the URL bar shows/hides; the whole rail re-rendered each
   time. Now only updates when the garment size really changes.
4. Detail.jsx: clicking the empty page around the piece did nothing (the layout covered the veil's close
   handler). Clicks on empty layout space now close the view.

`npm run build` passes after the changes.

## Unresolved / owner will notice
- Cutout quality: faint white fringe on the front's left cuff and edges; the back photo's right shoulder is
  clipped. Fine for a prototype; it is the brief's named main risk, so check it on the first real photos.
- The front photo still shows the real wooden hanger with the drawn hook above it; the back has no wooden
  hanger. Looks intentional-ish but is a visible inconsistency on flip.
- All 18 pieces are the same jacket, as asked, so the rail reads as repetitive.
- Not tested on real phones (DM deep link into the Instagram app, iOS scroll lock, real GPU).
- JS bundle 121 KB gzip; acceptable. Could trim motion later with LazyMotion if needed.

## Round 2: front-on rail (Opus)

Verdict: **pass** (fixes applied directly).

Checked on the dev server (5173) at 1440x900 (rest, hover) and 390x844 touch (rest, swiped):
front photos are no longer squashed, pieces overlap front-on, hover parts neighbours and swings the
piece forward, the centre piece does that on phone. Close travels back to the exact rail spot
(349,290,357 vs 349,290,357), focus returns, scroll lock released, no console errors. Build passes.

Fixed:
1. Detail.jsx: the open animation started from the wrong spot in dev (measured: desktop started at
   x860/w251 instead of x620/w357; phone 190 px too low). Cause confirmed: StrictMode re-runs the mount
   layout effect, and the second fromRail() measured against values jumped but not yet rendered. The
   cleanup now stops the mount animations and resets the values to rest. After: starts on the rail spot.
2. Rail.jsx: the per-piece shade overlay had `will-change: opacity` plus a mask, which made 18 extra
   garment-sized GPU layers (38 drawing layers, ~106 MB of raster at a 2.75x phone; now 20, ~65 MB).
   It fades at the same moments as the floor shadow, which repaints the piece anyway, so no new repaint cost.
   Also quoted the mask `url()`.

Owner will notice: nothing visual changed by these fixes. On phone the left neighbour parts only a little
(by design: 0.14 of the width), so it stays mostly hidden behind the centre piece.
