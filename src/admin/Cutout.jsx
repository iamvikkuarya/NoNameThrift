import { useCallback, useEffect, useRef, useState } from 'react'
import { api, toBlob } from './api.js'
import { Button, Problem, Screen, Tabs } from './ui.jsx'

export function Cutout({ piece }) {
  const canvas = useRef(null)
  const orig = useRef(null)
  const undo = useRef([])
  const dirty = useRef(false)
  const last = useRef(null)
  const [slots, setSlots] = useState(null)
  const [slot, setSlot] = useState(null)
  const [tool, setTool] = useState('erase')
  const [brush, setBrush] = useState(40)
  const [zoom, setZoom] = useState(1)
  const [undos, setUndos] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [ratio, setRatio] = useState(1)

  useEffect(() => {
    Promise.all(['front', 'back', 'side'].map((s) => api.photo(piece.code, s, 'cut').then((b) => b && s))).then((found) => {
      const have = found.filter(Boolean)
      setSlots(have)
      setSlot(have[0] ?? null)
    }, (e) => setError(e.message))
  }, [piece.code])

  useEffect(() => {
    if (!slot) return
    let gone = false
    setReady(false)
    Promise.all([api.photo(piece.code, slot, 'cut'), api.photo(piece.code, slot, 'orig')])
      .then((bs) => Promise.all(bs.map((b) => createImageBitmap(b))))
      .then(([cut, o]) => {
        if (gone) return
        const c = canvas.current
        c.width = cut.width
        c.height = cut.height
        setRatio(cut.width / cut.height)
        c.getContext('2d', { willReadFrequently: true }).drawImage(cut, 0, 0)
        orig.current = o
        undo.current = []
        dirty.current = false
        setUndos(0)
        setReady(true)
      })
      .catch((e) => !gone && setError(e.message))
    return () => {
      gone = true
    }
  }, [piece.code, slot])

  const save = useCallback(async () => {
    if (!dirty.current) return true
    try {
      await api.put(piece.code, slot, 'cut', await toBlob(canvas.current))
      dirty.current = false
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }, [piece.code, slot])

  // The phone's own Back button leaves without going through the arrow above, so brush edits
  // are also saved as the screen closes.
  const current = useRef(slot)
  current.current = slot
  useEffect(() => {
    const c = canvas.current
    return () => {
      if (!dirty.current) return
      dirty.current = false
      toBlob(c)
        .then((b) => api.put(piece.code, current.current, 'cut', b))
        .catch((e) => alert(`Your brush edits weren't saved. ${e.message}`))
    }
  }, [piece.code])

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * canvas.current.width, y: ((e.clientY - r.top) / r.height) * canvas.current.height, k: canvas.current.width / r.width }
  }
  const stroke = (a, b) => {
    const c = canvas.current
    const g = c.getContext('2d')
    const r = (brush / 2) * b.k
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r / 3)))
    g.save()
    g.beginPath()
    for (let i = 0; i <= steps; i++) {
      const x = a.x + ((b.x - a.x) * i) / steps
      const y = a.y + ((b.y - a.y) * i) / steps
      g.moveTo(x + r, y)
      g.arc(x, y, r, 0, Math.PI * 2)
    }
    if (tool === 'erase') {
      g.globalCompositeOperation = 'destination-out'
      g.fill()
    } else {
      g.clip()
      g.drawImage(orig.current, 0, 0, c.width, c.height)
    }
    g.restore()
    dirty.current = true
  }
  const down = (e) => {
    if (!ready || tool === 'scroll' || !e.isPrimary) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const c = canvas.current
    undo.current.push(c.getContext('2d').getImageData(0, 0, c.width, c.height))
    if (undo.current.length > 4) undo.current.shift() // full-size snapshots: iPhones run out of memory
    setUndos(undo.current.length)
    last.current = point(e)
    stroke(last.current, last.current)
  }
  const move = (e) => {
    if (!last.current || !e.isPrimary) return
    const p = point(e)
    stroke(last.current, p)
    last.current = p
  }
  const up = () => {
    last.current = null
  }
  const back = () => {
    const prev = undo.current.pop()
    if (!prev) return
    canvas.current.getContext('2d').putImageData(prev, 0, 0)
    dirty.current = true
    setUndos(undo.current.length)
  }

  return (
    <Screen title="Check cutout" width="lg" back={`#/${piece.code}/photos`} onBack={async (e) => { if (!dirty.current) return; e.preventDefault(); if (await save()) location.hash = `#/${piece.code}/photos` }} right={piece.code}
      footer={<Button disabled={!ready} onClick={async () => { if (await save()) location.hash = `#/${piece.code}/align` }}>Continue</Button>}>
      <Problem>{error}</Problem>
      {slots && !slots.length && <p className="text-sm text-neutral-500">No cutouts yet. Go back and add a photo.</p>}
      {slots?.length > 0 && <Tabs value={slot} onChange={async (s) => { if (s !== slot && (await save())) setSlot(s) }} items={slots.map((s) => [s, s])} />}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
      <div className="[--fit:50dvh] max-h-[var(--fit)] overflow-auto lg:[--fit:calc(100dvh-15.5rem)] rounded-xl border border-neutral-200 bg-[repeating-conic-gradient(#e5e5e5_0_25%,#fff_0_50%)] bg-[length:20px_20px]">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          style={{ width: `calc(${zoom} * min(100%, var(--fit) * ${ratio}))`, maxWidth: 'none', margin: '0 auto', touchAction: tool === 'scroll' ? 'pan-x pan-y' : 'none', opacity: ready ? 1 : 0.3 }} className="block" />
      </div>
      <div className="flex flex-col gap-3 lg:gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tool} onChange={setTool} items={[['erase', 'Erase'], ['restore', 'Restore'], ['scroll', 'Scroll']]} />
        <button type="button" onClick={back} disabled={!undos} className="h-11 rounded-lg bg-neutral-100 px-3 text-sm disabled:opacity-40">Undo</button>
      </div>
      <label className="flex items-center gap-3 text-sm"><span className="w-12">Brush</span>
        <input type="range" min="10" max="120" value={brush} onChange={(e) => setBrush(+e.target.value)} className="h-11 flex-1" />
      </label>
      <label className="flex items-center gap-3 text-sm"><span className="w-12">Zoom</span>
        <input type="range" min="1" max="4" step="0.5" value={zoom} onChange={(e) => setZoom(+e.target.value)} className="h-11 flex-1" />
      </label>
      </div>
      </div>
    </Screen>
  )
}
