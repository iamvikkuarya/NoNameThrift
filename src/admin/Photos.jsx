import { useEffect, useRef, useState } from 'react'
import { api, shrink } from './api.js'
import { Button, Problem, Screen, Tabs, src } from './ui.jsx'

const SLOTS = [
  ['front', 'Front'],
  ['back', 'Back'],
  ['side', 'Side'],
  ['closeup', 'Close-up'],
]

export function Photos({ piece, patch }) {
  const [state, setState] = useState({})
  const [error, setError] = useState('')
  const [thumbs, setThumbs] = useState({})
  const [viewing, setViewing] = useState(null)
  const set = (slot, v) => setState((s) => ({ ...s, [slot]: v }))

  // cutouts from an earlier visit that haven't been aligned yet
  useEffect(() => {
    for (const [slot] of SLOTS) {
      if (slot === 'closeup') continue
      api.photo(piece.code, slot, 'cut').then((b) => {
        if (!b) return
        set(slot, 'ready')
        setThumbs((t) => ({ ...t, [slot]: URL.createObjectURL(b) }))
      }, () => {})
    }
  }, []) // eslint-disable-line

  const pick = async (slot, input) => {
    const file = input.files[0]
    input.value = ''
    if (!file) return
    setError('')
    set(slot, 'working')
    try {
      const res = await api.upload(piece.code, slot, await shrink(file))
      if (slot === 'closeup') patch(res)
      else {
        const b = await api.photo(piece.code, slot, 'cut')
        setThumbs((t) => ({ ...t, [slot]: URL.createObjectURL(b) }))
      }
      set(slot, 'ready')
    } catch (e) {
      set(slot, null)
      setError(e.message)
    }
  }

  const discard = async (e, slot) => {
    e.preventDefault()
    setError('')
    try {
      await api.discard(piece.code, slot)
      set(slot, null)
      setThumbs((t) => ({ ...t, [slot]: null }))
    } catch (err) {
      setError(err.message)
    }
  }

  const draft = piece.status === 'draft'
  const rail = piece.rail_position != null || !!piece.for_rail
  const required = rail ? ['front', 'back', 'side'] : ['front', 'back']
  const choose = async (v) => {
    setError('')
    patch({ ...piece, for_rail: v ? 1 : 0 })
    try {
      patch(await api.update(piece.code, { for_rail: v }))
    } catch (err) {
      patch(piece)
      setError(err.message)
    }
  }

  const working = Object.values(state).includes('working')
  const has = (slot) => !!piece[slot] || state[slot] === 'ready'
  const need = SLOTS.find(([s]) => required.includes(s) && !has(s))
  const fresh = SLOTS.some(([s]) => s !== 'closeup' && state[s] === 'ready')
  return (
    <Screen title="Photos" width="md" back={`#/${piece.code}/review`} right={piece.code}
      footer={
        <Button disabled={working || !!need} onClick={() => (location.hash = `#/${piece.code}/${fresh ? 'cutout' : 'details'}`)}>
          {working ? 'Removing background…' : need ? `Add the ${need[1].toLowerCase()} photo first` : 'Continue'}
        </Button>
      }>
      {draft && (
        <fieldset>
          <legend className="mb-1 text-sm">Where does it go?</legend>
          <Tabs value={rail ? 'rail' : 'rest'} onChange={(v) => (v === 'rail') !== rail && choose(v === 'rail')} items={[['rail', 'Rail'], ['rest', 'The rest']]} />
          <p className="mt-2 text-xs text-neutral-500">{rail ? 'Needs front, back and side. Jackets on the rail hang side-on.' : 'Needs front and back.'}</p>
        </fieldset>
      )}
      {!draft && rail && piece.rail_position == null && !has('side') && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Add a side photo to put this jacket on the rail.</p>
      )}
      <p className="text-sm text-neutral-500">On a stand, plain wall, nobody in the frame. Backgrounds are removed as you add each photo.</p>
      <Problem>{error}</Problem>
      <div className="grid gap-3 md:grid-cols-2 md:gap-4">
      {SLOTS.map(([slot, label]) => {
        const hint = required.includes(slot) ? 'Required' : slot === 'closeup' ? 'Optional, background kept' : 'Optional'
        const thumb = thumbs[slot] || src(piece[slot])
        return (
          <label key={slot} className="flex cursor-pointer items-center gap-3 rounded-xl border border-neutral-200 p-2 hover:bg-neutral-50 focus-within:ring-2 focus-within:ring-neutral-900">
            <span className="flex h-16 w-16 flex-none items-center justify-center overflow-hidden rounded-lg bg-neutral-100 text-2xl text-neutral-400">
              {thumb && state[slot] !== 'working' ? (
                <button type="button" onClick={(e) => { e.preventDefault(); setViewing([slot, label, thumb]) }} aria-label={`Enlarge ${label} photo`} className="h-full w-full cursor-zoom-in">
                  <img src={thumb} alt="" className="h-full w-full object-contain" />
                </button>
              ) : '+'}
            </span>
            <span className="flex-1">
              <span className="block text-sm">{label}</span>
              <span className="block text-xs text-neutral-500">
                {state[slot] === 'working' ? 'Uploading and processing…' : state[slot] === 'ready' && slot !== 'closeup' ? 'New photo, not saved to the jacket yet. Continue to finish it.' : has(slot) ? 'Done. Tap to replace.' : hint}
              </span>
            </span>
            {thumb && state[slot] !== 'working' && (
              <button type="button" onClick={(e) => { e.preventDefault(); setViewing([slot, label, thumb]) }} className="h-11 flex-none rounded-lg px-2 text-xs font-medium underline hover:bg-neutral-100">View</button>
            )}
            {state[slot] === 'ready' && slot !== 'closeup' && (
              <button type="button" onClick={(e) => discard(e, slot)} className="h-11 flex-none rounded-lg px-2 text-xs text-red-700 hover:bg-red-50">Discard</button>
            )}
            <input type="file" accept="image/*" data-slot={slot} className="sr-only" disabled={state[slot] === 'working'} onChange={(e) => pick(slot, e.target)} />
          </label>
        )
      })}
      </div>
      {viewing && <Viewer code={piece.code} slot={viewing[0]} label={viewing[1]} url={viewing[2]} onClose={() => setViewing(null)} />}
    </Screen>
  )
}

const BACKDROPS = {
  cutout: 'bg-[repeating-conic-gradient(#e5e5e5_0_25%,#fff_0_50%)] bg-[length:20px_20px]',
  dark: 'bg-neutral-900',
  original: 'bg-neutral-100',
}

// Full screen look at one photo, to check the background came off cleanly.
function Viewer({ code, slot, label, url, onClose }) {
  const dialog = useRef(null)
  const [view, setView] = useState('cutout')
  const [original, setOriginal] = useState(null)
  const [zoom, setZoom] = useState(false)
  const cut = slot !== 'closeup' // the close-up keeps its background
  const spot = useRef(null) // where the photo was tapped, as a share of its width and height

  // zoom into the tapped spot, not the top left corner
  useEffect(() => {
    if (!zoom || !spot.current) return
    const box = dialog.current.querySelector('[data-scroll]')
    const img = box.firstElementChild
    box.scrollLeft = spot.current.x * img.clientWidth - box.clientWidth / 2
    box.scrollTop = spot.current.y * img.clientHeight - box.clientHeight / 2
  }, [zoom])
  const toggle = (e) => {
    const img = e.currentTarget
    if (!zoom) {
      // unzoomed, the photo is letterboxed inside its element
      const r = img.getBoundingClientRect()
      const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight)
      const w = img.naturalWidth * k
      const h = img.naturalHeight * k
      spot.current = { x: (e.clientX - r.left - (r.width - w) / 2) / w, y: (e.clientY - r.top - (r.height - h) / 2) / h }
    }
    setZoom(!zoom)
  }

  useEffect(() => {
    dialog.current.showModal()
  }, [])
  useEffect(() => {
    if (!cut) return
    let gone = false
    let made
    api.photo(code, slot, 'orig').then((b) => {
      if (b && !gone) setOriginal((made = URL.createObjectURL(b)))
    }, () => {})
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [code, slot, cut])

  const tabs = [['cutout', 'Cutout'], ['dark', 'On black'], ...(original ? [['original', 'Original']] : [])]
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={`${label} photo`} className="m-0 flex h-dvh max-h-none w-screen max-w-none flex-col gap-3 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-medium">{label}</h2>
        <button type="button" onClick={() => dialog.current.close()} className="h-11 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white">Close</button>
      </div>
      {cut && <Tabs value={view} onChange={setView} items={tabs} />}
      <div data-scroll className={`min-h-0 flex-1 overflow-auto rounded-xl border border-neutral-200 ${BACKDROPS[cut ? view : 'original']}`}>
        <img
          src={view === 'original' && original ? original : url}
          alt={`${label} photo`}
          onClick={toggle}
          className={zoom ? 'w-[250%] max-w-none cursor-zoom-out md:w-[150%]' : 'h-full w-full cursor-zoom-in object-contain'}
        />
      </div>
      <p className="text-center text-xs text-neutral-500">Tap the photo to zoom {zoom ? 'out' : 'in'}.</p>
    </dialog>
  )
}
