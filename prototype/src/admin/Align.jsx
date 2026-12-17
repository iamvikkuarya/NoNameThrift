import { useEffect, useRef, useState } from 'react'
import { api, toBlob } from './api.js'
import { Button, Problem, Screen, Tabs, src } from './ui.jsx'

// The shop draws its hook at this exact spot on every 900x1000 photo (see Garment.jsx).
const HOOK = 'M450 112 V76 C450 60 476 54 476 24 C476 6 464 -6 450 -6 C437 -6 427 -1 427 7'
const W = 900
const H = 1000
// where the existing photos sit on that canvas
const FIT = {
  front: { cx: 450, top: 96, w: 866, h: 832 },
  back: { cx: 450, top: 96, w: 830, h: 832 },
  side: { cx: 465, top: 98, w: 500, h: 890 },
}

function autoFit(bmp, slot) {
  const k = 300 / Math.max(bmp.width, bmp.height)
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(bmp, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height).data
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (d[(y * c.width + x) * 4 + 3] > 40) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1)
      }
  if (x1 <= x0) return { x: 0, y: 0, s: W / bmp.width }
  const f = FIT[slot]
  const s = Math.min(f.w / ((x1 - x0) / k), f.h / ((y1 - y0) / k))
  return { x: f.cx - ((x0 + x1) / 2 / k) * s, y: f.top - (y0 / k) * s, s }
}

const paint = (g, { bmp, t }) => {
  g.clearRect(0, 0, W, H)
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, t.x, t.y, bmp.width * t.s, bmp.height * t.s)
}

export function Align({ piece, patch }) {
  const canvas = useRef(null)
  const items = useRef({})
  const pointers = useRef(new Map())
  const [slots, setSlots] = useState(null)
  const [slot, setSlot] = useState(null)
  const [, redraw] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all(['front', 'back', 'side'].map(async (s) => {
      const b = await api.photo(piece.code, s, 'cut')
      if (!b) return null
      const bmp = await createImageBitmap(b)
      items.current[s] = { bmp, t: autoFit(bmp, s) }
      return s
    })).then((found) => {
      const have = found.filter(Boolean)
      setSlots(have)
      setSlot(have[0] ?? null)
    }, (e) => setError(e.message))
  }, [piece.code])

  const item = items.current[slot]
  useEffect(() => {
    if (item) paint(canvas.current.getContext('2d'), item)
  })

  const change = (fn) => {
    fn(item.t)
    redraw((n) => n + 1)
  }
  const scaleAt = (t, factor, px, py) => {
    const s = Math.min(8, Math.max(0.05, t.s * factor))
    const f = s / t.s
    t.x = px - (px - t.x) * f
    t.y = py - (py - t.y) * f
    t.s = s
  }
  // React's onWheel is passive, and zooming must not scroll the page as well
  const wheel = useRef()
  wheel.current = (e) => {
    if (!item) return
    e.preventDefault()
    change((t) => scaleAt(t, e.deltaY < 0 ? 1.04 : 0.96, at(e).x, at(e).y))
  }
  useEffect(() => {
    const c = canvas.current
    const on = (e) => wheel.current(e)
    c.addEventListener('wheel', on, { passive: false })
    return () => c.removeEventListener('wheel', on)
  }, [])
  const at = (e) => {
    const r = canvas.current.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }
  const down = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, at(e))
  }
  const move = (e) => {
    const m = pointers.current
    if (!item || !m.has(e.pointerId)) return
    const before = [...m.values()]
    m.set(e.pointerId, at(e))
    const after = [...m.values()]
    change((t) => {
      if (after.length === 1) {
        t.x += after[0].x - before[0].x
        t.y += after[0].y - before[0].y
      } else {
        const mid = (p) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 })
        const span = (p) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1
        const a = mid(before), b = mid(after)
        t.x += b.x - a.x
        t.y += b.y - a.y
        scaleAt(t, span(after) / span(before), b.x, b.y)
      }
    })
  }
  const up = (e) => pointers.current.delete(e.pointerId)

  const finish = async () => {
    setBusy(true)
    setError('')
    try {
      for (const s of slots) {
        const c = document.createElement('canvas')
        c.width = W
        c.height = H
        paint(c.getContext('2d'), items.current[s])
        patch(await api.put(piece.code, s, 'final', await toBlob(c)))
      }
      location.hash = `#/${piece.code}/details`
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <Screen title="Align to hook" width="lg" back={`#/${piece.code}/cutout`} right={piece.code}
      footer={<Button disabled={!slots?.length || busy} onClick={finish}>{busy ? 'Saving photos…' : 'Continue'}</Button>}>
      <Problem>{error}</Problem>
      {slots && !slots.length && <p className="text-sm text-neutral-500">No cutouts to align. Go back and add a photo.</p>}
      {slots?.length > 0 && <Tabs value={slot} onChange={setSlot} items={slots.map((s) => [s, s])} />}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
      <div className="relative mx-auto w-full max-w-[min(100%,48dvh)] lg:max-w-[min(100%,calc((100dvh-15.5rem)*.9))] overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50">
        <canvas ref={canvas} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="block aspect-[9/10] w-full touch-none" />
        {slot && slot !== 'front' && items.current.front && <Ghost item={items.current.front} />}
        {slot && slot !== 'front' && !items.current.front && piece.front && (
          <img src={src(piece.front)} alt="" className="pointer-events-none absolute inset-0 h-full w-full opacity-15" />
        )}
        <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 h-full w-full" fill="none" aria-hidden="true">
          <path d={HOOK} stroke="#e11" strokeWidth="7" strokeLinecap="round" />
          <path d="M450 112V1000" stroke="#e11" strokeWidth="2" strokeDasharray="10 14" opacity=".5" />
        </svg>
      </div>
      <div className="flex flex-col gap-3 lg:gap-4">
      <p className="text-xs text-neutral-500 lg:text-sm">Drag to move, pinch or scroll to resize. The collar should meet the bottom of the red hook.</p>
      {item && (
        <div className="flex gap-2">
          <Button quiet aria-label="Smaller" onClick={() => change((t) => scaleAt(t, 0.96, 450, 450))}>−</Button>
          <Button quiet aria-label="Bigger" onClick={() => change((t) => scaleAt(t, 1.04, 450, 450))}>+</Button>
          <Button quiet onClick={() => { item.t = autoFit(item.bmp, slot); redraw((n) => n + 1) }}>Reset</Button>
        </div>
      )}
      </div>
      </div>
    </Screen>
  )
}

function Ghost({ item }) {
  const ref = useRef(null)
  useEffect(() => {
    paint(ref.current.getContext('2d'), item)
  })
  return <canvas ref={ref} width={W} height={H} className="pointer-events-none absolute inset-0 h-full w-full opacity-15" />
}
