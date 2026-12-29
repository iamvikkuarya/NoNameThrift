import { useRef, useState } from 'react'

// Numbered cards that can be dragged (or moved with the arrow keys) into a new order.
export function Sortable({ section, list, locked, reload, onError, onSave, name, render }) {
  const [order, setOrder] = useState(null) // codes, while they differ from what is saved
  const [dragging, setDragging] = useState(null)
  const [saving, setSaving] = useState(false)
  const latest = useRef(null)
  // not the button's disabled state: a disabled button drops keyboard focus
  const busy = useRef(false)
  const codes = list.map((p) => p.code)
  const shown = order ? order.map((c) => list.find((p) => p.code === c)).filter(Boolean) : list

  const move = (code, to) => {
    const next = [...(latest.current ?? codes)]
    const from = next.indexOf(code)
    if (to < 0 || to >= next.length || to === from) return
    next.splice(to, 0, ...next.splice(from, 1))
    latest.current = next
    setOrder(next)
  }
  const save = async () => {
    const next = latest.current
    setDragging(null)
    if (!next) return
    busy.current = true
    setSaving(true)
    onError('')
    try {
      await onSave(next)
    } catch (e) {
      onError(e.message)
    }
    await reload()
    latest.current = null
    setOrder(null)
    busy.current = false
    setSaving(false)
  }
  const drag = (e, code) => {
    // near the top or bottom of the screen, bring the rest of the list into view
    if (e.clientY < 90) scrollBy(0, -14)
    else if (e.clientY > innerHeight - 130) scrollBy(0, 14)
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(`[data-sort="${section}"]`)
    if (over) move(code, (latest.current ?? codes).indexOf(over.dataset.code))
  }

  return (
    <ol className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3">
      {shown.map((p, i) => (
        <li key={p.code} data-sort={section} data-code={p.code}
          className={`flex min-w-0 items-center rounded-xl border ${dragging === p.code ? 'border-neutral-900 bg-neutral-100 ring-1 ring-neutral-900' : 'border-neutral-200'}`}>
          <span className="w-8 flex-none text-center text-base font-semibold tabular-nums">{i + 1}</span>
          <div className="min-w-0 flex-1">{render(p)}</div>
          <button type="button" disabled={locked} aria-disabled={saving} aria-label={`Move ${name(p)}, now number ${i + 1}. Use the arrow keys.`}
            className="h-14 w-11 flex-none cursor-grab touch-none select-none rounded-lg text-xl text-neutral-500 hover:bg-neutral-100 active:cursor-grabbing disabled:opacity-30 aria-disabled:opacity-30"
            onPointerDown={(e) => {
              if (e.button !== 0 || busy.current) return
              // not captured on the button: the card moves in the page as it is dragged
              e.preventDefault()
              const id = e.pointerId
              const on = (ev) => ev.pointerId === id && drag(ev, p.code)
              const off = (ev) => {
                if (ev.pointerId !== id) return
                removeEventListener('pointermove', on)
                removeEventListener('pointerup', off)
                removeEventListener('pointercancel', off)
                save()
              }
              addEventListener('pointermove', on)
              addEventListener('pointerup', off)
              addEventListener('pointercancel', off)
              setDragging(p.code)
            }}
            onKeyDown={(e) => {
              const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]
              if (!step) return
              e.preventDefault()
              if (busy.current) return
              move(p.code, i + step)
              save()
            }}>
            ⠿
          </button>
        </li>
      ))}
    </ol>
  )
}
