import { useEffect, useState } from 'react'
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
          <label key={slot} className="flex cursor-pointer items-center gap-3 rounded-xl border border-neutral-200 p-2 hover:bg-neutral-50">
            <span className="flex h-16 w-16 flex-none items-center justify-center overflow-hidden rounded-lg bg-neutral-100 text-2xl text-neutral-400">
              {thumb ? <img src={thumb} alt="" className="h-full w-full object-contain" /> : '+'}
            </span>
            <span className="flex-1">
              <span className="block text-sm">{label}</span>
              <span className="block text-xs text-neutral-500">
                {state[slot] === 'working' ? 'Uploading and processing…' : state[slot] === 'ready' && slot !== 'closeup' ? 'New photo, not saved to the jacket yet. Continue to finish it.' : has(slot) ? 'Done. Tap to replace.' : hint}
              </span>
            </span>
            {state[slot] === 'ready' && slot !== 'closeup' && (
              <button type="button" onClick={(e) => discard(e, slot)} className="h-11 flex-none rounded-lg px-2 text-xs text-red-700 hover:bg-red-50">Discard</button>
            )}
            <input type="file" accept="image/*" data-slot={slot} className="sr-only" disabled={state[slot] === 'working'} onChange={(e) => pick(slot, e.target)} />
          </label>
        )
      })}
      </div>
    </Screen>
  )
}
