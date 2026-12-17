import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Button, Problem, Screen } from './ui.jsx'

const FIELDS = ['name', 'price', 'size', 'condition', 'chest', 'length', 'fit', 'fabric', 'about', 'flaws']
const input = 'mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 text-base'

export function Details({ piece, patch }) {
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, piece[k] ?? ''])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(f)
  const dirty = useRef(false)
  const queue = useRef(Promise.resolve(true))
  const draft = piece.status === 'draft'

  // one save at a time, so an older one can't land after a newer one
  const save = () =>
    (queue.current = queue.current.then(async () => {
      if (!dirty.current) return true
      dirty.current = false
      try {
        patch(await api.update(piece.code, latest.current))
        setError('')
        return true
      } catch (e) {
        dirty.current = true
        setError(e.message)
        return false
      }
    }))
  // drafts save as you type; a live jacket only changes when you press Save
  useEffect(() => {
    if (!draft || !dirty.current) return
    const t = setTimeout(save, 600)
    return () => clearTimeout(t)
  }, [f]) // eslint-disable-line
  useEffect(() => () => { if (draft) save() }, []) // eslint-disable-line
  useEffect(() => {
    if (draft) return
    const warn = (e) => dirty.current && e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [draft])
  const onBack = (e) => {
    if (!draft && dirty.current && !confirm('Leave without saving your changes?')) e.preventDefault()
  }

  const field = (k) => ({
    name: k,
    value: f[k],
    onChange: (e) => {
      dirty.current = true
      latest.current = { ...latest.current, [k]: e.target.value }
      setF(latest.current)
    },
  })

  return (
    <Screen title="Details" width="md" onBack={onBack} back={`#/${piece.code}/${draft ? 'photos' : 'review'}`} right={piece.code}
      footer={
        <Button disabled={busy} onClick={async () => {
          setBusy(true)
          if (await save()) location.hash = `#/${piece.code}/review`
          else setBusy(false)
        }}>{draft ? 'Review' : 'Save changes'}</Button>
      }>
      <Problem>{error}</Problem>
      <label className="text-sm">Name<input {...field('name')} className={`${input} h-12`} placeholder="Back alley biker" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">Price (₹)<input {...field('price')} inputMode="numeric" className={`${input} h-12`} placeholder="1699" /></label>
        <label className="text-sm">Size
          <select {...field('size')} className={`${input} h-12`}>
            <option value="">Pick</option>
            {['XS', 'S', 'M', 'L', 'XL', 'XXL'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="text-sm">Chest (in)<input {...field('chest')} inputMode="decimal" className={`${input} h-12`} placeholder="24" /></label>
        <label className="text-sm">Length (in)<input {...field('length')} inputMode="decimal" className={`${input} h-12`} placeholder="25" /></label>
      </div>
      <label className="text-sm">Condition
        <select {...field('condition')} className={`${input} h-12`}>
          <option value="">Pick</option>
          {[10, 9, 8, 7, 6, 5].map((n) => <option key={n}>{n}/10</option>)}
        </select>
      </label>
      <label className="text-sm">Fit<input {...field('fit')} className={`${input} h-12`} placeholder="Boxy, cropped" /></label>
      <label className="text-sm">Fabric<input {...field('fabric')} className={`${input} h-12`} placeholder="Waxed cotton" /></label>
      <label className="text-sm">About<textarea {...field('about')} rows="3" className={`${input} py-2`} placeholder="One or two lines about the jacket" /></label>
      <label className="text-sm">Flaws<textarea {...field('flaws')} rows="3" className={`${input} py-2`} placeholder="Light fading on left cuff" /></label>
    </Screen>
  )
}
