import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Button, Problem, Screen } from './ui.jsx'
import { BAD_PRICE, readPrice } from '../../worker/price.js'
import { BAD_POST, readPost } from '../../worker/instagram.js'

const FIELDS = ['name', 'price', 'size', 'condition', 'chest', 'length', 'fit', 'fabric', 'about', 'flaws', 'instagram']
const input = 'mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 text-base'

export function Details({ piece, patch }) {
  const [f, setF] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, String(piece[k] ?? '')])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const latest = useRef(f)
  const saved = useRef(f)
  const queue = useRef(Promise.resolve(true))
  const draft = piece.status === 'draft'
  const badPrice = readPrice(f.price) === undefined
  const badPost = readPost(f.instagram) === undefined

  // Only what was changed here is sent, so another admin's edits to the other fields survive.
  // A price that isn't a number, or half a link, stays behind, so it can't hold the other fields back.
  const changed = () => FIELDS.filter((k) => latest.current[k] !== saved.current[k])
  const dirty = () => changed().length > 0

  // A live jacket saves only when asked, so what is typed is also kept in this tab: the phone's
  // own Back button leaves this screen without asking.
  const stashKey = `nnt-unsaved-${piece.code}`
  const stash = () => {
    const keys = changed()
    if (keys.length) sessionStorage.setItem(stashKey, JSON.stringify(Object.fromEntries(keys.map((k) => [k, latest.current[k]]))))
    else sessionStorage.removeItem(stashKey)
  }
  const [kept, setKept] = useState(() => (draft ? null : JSON.parse(sessionStorage.getItem(stashKey))))
  const edit = (values) => {
    latest.current = { ...latest.current, ...values }
    setF(latest.current)
    if (!draft) stash()
  }

  // one save at a time, so an older one can't land after a newer one
  const save = () =>
    (queue.current = queue.current.then(async () => {
      const readers = { price: readPrice, instagram: readPost }
      const keys = changed().filter((k) => readers[k]?.(latest.current[k]) !== undefined || !readers[k])
      if (!keys.length) return true
      const sent = Object.fromEntries(keys.map((k) => [k, latest.current[k]]))
      try {
        patch(await api.update(piece.code, sent))
        saved.current = { ...saved.current, ...sent }
        if (!draft) stash()
        setError('')
        return true
      } catch (e) {
        setError(e.message)
        return false
      }
    }))
  // drafts save as you type; a live jacket only changes when you press Save
  useEffect(() => {
    if (!draft || !dirty()) return
    const t = setTimeout(save, 600)
    return () => clearTimeout(t)
  }, [f]) // eslint-disable-line
  useEffect(() => () => { if (draft) save() }, []) // eslint-disable-line
  useEffect(() => {
    if (draft) return
    const warn = (e) => dirty() && e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [draft])
  const onBack = (e) => {
    if (draft || !dirty()) return
    if (confirm('Leave without saving your changes?')) sessionStorage.removeItem(stashKey)
    else e.preventDefault()
  }

  const field = (k) => ({
    name: k,
    value: f[k],
    onChange: (e) => edit({ [k]: e.target.value }),
  })

  return (
    <Screen title="Details" width="md" onBack={onBack} back={`#/${piece.code}/${draft ? 'photos' : 'review'}`} right={piece.code}
      footer={
        <Button disabled={busy} onClick={async () => {
          if (badPrice) return setError(BAD_PRICE)
          if (badPost) return setError(BAD_POST)
          setBusy(true)
          if (await save()) location.hash = `#/${piece.code}/review`
          else setBusy(false)
        }}>{draft ? 'Review' : 'Save changes'}</Button>
      }>
      <Problem>{error}</Problem>
      {kept && (
        <div className="flex flex-col gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <p>You left this screen with changes that weren't saved.</p>
          <div className="flex gap-2">
            <Button quiet onClick={() => { edit(kept); setKept(null) }}>Bring them back</Button>
            <Button quiet onClick={() => { sessionStorage.removeItem(stashKey); setKept(null) }}>Discard</Button>
          </div>
        </div>
      )}
      <label className="text-sm">Name<input {...field('name')} className={`${input} h-12`} placeholder="Back alley biker" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">Price (₹)<input {...field('price')} inputMode="numeric" className={`${input} h-12`} placeholder="1699" aria-invalid={badPrice} />{badPrice && <span className="mt-1 block text-xs text-red-700">{BAD_PRICE}</span>}</label>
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
      <label className="text-sm">Instagram post link<input {...field('instagram')} type="url" inputMode="url" className={`${input} h-12`} placeholder="https://www.instagram.com/p/…" aria-invalid={badPost} />{badPost && <span className="mt-1 block text-xs text-red-700">{BAD_POST}</span>}</label>
    </Screen>
  )
}
