// Where an uploaded cutout lands on the shop's 900x1000 canvas.
export const W = 900
export const H = 1000
// The shop draws its hook wire up from here, behind the photo (see Garment.jsx).
// Whatever is under it, collar or wooden hanger, has to come up at least this far.
const HOOK_X = 450
const HOOK_END = 112
// narrower than this is a stray wire, not the garment or its hanger
const SOLID = 24
// how far below the highest point still counts as the top of the neck
const NECK_DEPTH = 45
// never pull a low neckline up further than this; past it, the person decides
const MAX_LIFT = 60
// where the existing photos sit on that canvas
const FIT = {
  front: { top: 96, w: 866, h: 832 },
  back: { top: 96, w: 830, h: 832 },
  side: { top: 98, w: 500, h: 890 },
}

// a small copy of the cutout, enough to measure it
function scan(bmp) {
  const k = 300 / Math.max(bmp.width, bmp.height)
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(bmp, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height).data
  return { k, w: c.width, h: c.height, on: (x, y) => d[(y * c.width + x) * 4 + 3] > 40 }
}

// Middle of the neck, in photo pixels: the hanger's tip, or the two sides of a collar.
// Sleeves and whatever else got into the shot don't move it, unlike the middle of the whole cutout.
function neck({ k, w, h, on }, s, left, right) {
  const half = Math.max(1, Math.round((SOLID / 2 / s) * k))
  // only the middle of the cutout: a raised shoulder or a stray object is not the neck
  const from = Math.max(half, Math.round(left + (right - left) * 0.25))
  const to = Math.min(w - 1 - half, Math.round(right - (right - left) * 0.25))
  const tops = []
  for (let x = from; x <= to; x++) {
    for (let y = 0; y < h; y++) {
      let i = x - half
      while (i <= x + half && on(i, y)) i++
      if (i > x + half) { tops.push([x, y]); break }
    }
  }
  if (!tops.length) return null
  const highest = Math.min(...tops.map(([, y]) => y))
  const near = tops.filter(([, y]) => y - highest <= (NECK_DEPTH / s) * k).map(([x]) => x)
  return (Math.min(...near) + Math.max(...near) + 1) / 2 / k
}

// highest point of the photo right under the hook, in photo pixels (null if nothing is there)
function topUnderHook({ k, w, h, on }, t) {
  const at = (canvasX) => Math.round(((canvasX - t.x) / t.s) * k)
  const from = Math.max(0, at(HOOK_X - SOLID / 2))
  const to = Math.min(w - 1, at(HOOK_X + SOLID / 2))
  if (from > to) return null
  for (let y = 0; y < h; y++) {
    let x = from
    while (x <= to && on(x, y)) x++
    if (x > to) return y / k
  }
  return null
}

export function autoFit(bmp, slot) {
  const img = scan(bmp)
  let x0 = img.w, y0 = img.h, x1 = 0, y1 = 0
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++)
      if (img.on(x, y)) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1)
      }
  if (x1 <= x0) return { x: 0, y: 0, s: W / bmp.width }
  const f = FIT[slot]
  const s = Math.min(f.w / ((x1 - x0) / img.k), f.h / ((y1 - y0) / img.k))
  const middle = neck(img, s, x0, x1) ?? (x0 + x1) / 2 / img.k
  const t = { x: HOOK_X - middle * s, y: f.top - (y0 / img.k) * s, s }
  const under = topUnderHook(img, t)
  if (under != null) t.y -= Math.min(MAX_LIFT, Math.max(0, under * s - (y0 / img.k) * s))
  return t
}

export function reachesHook(bmp, t) {
  const under = topUnderHook(scan(bmp), t)
  return under != null && t.y + under * t.s <= HOOK_END
}
