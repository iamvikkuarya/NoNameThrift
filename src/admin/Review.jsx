import { useState } from 'react'
import { api } from './api.js'
import { Button, Problem, Screen, src } from './ui.jsx'

export function Review({ piece, pieces, patch, reload }) {
  const onRail = piece.rail_position != null
  const rail = pieces.filter((p) => p.rail_position != null && p.code !== piece.code).sort((a, b) => a.rail_position - b.rail_position)
  const [wantRail, setWantRail] = useState(!!piece.for_rail)
  const [askSide, setAskSide] = useState(false)
  const [replace, setReplace] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const full = rail.length >= 8
  const code = piece.code

  const run = async (fn, then) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      await reload()
      if (then) location.hash = then
    } catch (e) {
      setError(e.message)
      // it may have been refused because the piece changed, so show how it stands now
      await reload().catch(() => {})
    }
    setBusy(false)
  }
  const toggleRail = (on) => {
    setWantRail(on)
    setError('')
    api.update(code, { for_rail: on }).then(patch, (e) => setError(e.message))
  }
  const addSide = () =>
    run(() => api.update(code, { for_rail: true }), `#/${code}/photos`)
  const railChange = () => ({ rail: true, replace: full ? replace : undefined })
  const publish = () => {
    if (wantRail && !piece.side) return setAskSide(true)
    if (wantRail && full && !replace) return setError('The rail is full. Pick a jacket to replace.')
    run(() => api.status(code, { status: 'live', ...(wantRail ? railChange() : {}) }), '#/')
  }

  const status = { draft: 'Draft', live: onRail ? 'Live, on the rail' : 'Live', sold: onRail ? 'Sold, on the rail' : 'Sold, on the site', removed: 'Removed from site' }[piece.status]
  const row = 'flex h-12 items-center justify-between rounded-lg border border-neutral-200 px-3 text-sm hover:bg-neutral-50'
  return (
    <Screen title={code} back="#/" right={status}
      footer={piece.status === 'draft'
        ? <Button disabled={busy} onClick={publish}>Publish</Button>
        : piece.status === 'live'
          ? <Button quiet disabled={busy} onClick={() => confirm(`Mark ${code} as sold? It stays on the site with a Sold mark until you remove it.`) && run(() => api.status(code, { status: 'sold' }), '#/')}>Mark as sold</Button>
          : piece.status === 'sold'
            ? <Button disabled={busy} onClick={() => confirm(`Remove ${code} from the site? Customers won't see it any more.`) && run(() => api.status(code, { status: 'removed' }), '#/')}>Remove from site</Button>
            : <Button disabled={busy} onClick={() => run(() => api.status(code, { status: 'live' }), '#/')}>Put back on sale</Button>}>
      <div className="flex items-center gap-3 rounded-xl border border-neutral-200 p-2">
        <span className="flex h-20 w-20 flex-none items-center justify-center overflow-hidden rounded-lg bg-neutral-100">
          {piece.front && <img src={src(piece.front)} alt="" className="h-full w-full object-contain" />}
        </span>
        <span>
          <span className="block text-sm">{piece.name || 'Untitled'}</span>
          <span className="block text-xs text-neutral-500">{[piece.size, piece.price && `₹${piece.price.toLocaleString('en-IN')}`].filter(Boolean).join(' · ') || 'No details yet'}</span>
        </span>
      </div>
      <Problem>{error}</Problem>
      <a href={`#/${code}/photos`} className={row}>Photos<span className="text-neutral-500">Edit ›</span></a>
      <a href={`#/${code}/details`} className={row}>Details<span className="text-neutral-500">Edit ›</span></a>
      {piece.front && <a href={`/?preview=${code}`} target="_blank" className={row}>Preview on site<span className="text-neutral-500">↗</span></a>}
      {piece.status === 'sold' && (
        <Button quiet disabled={busy} onClick={() => run(() => api.status(code, { status: 'live' }), '#/')}>Not sold? Put back on sale</Button>
      )}
      {(piece.status === 'draft' || piece.status === 'live' || (piece.status === 'sold' && onRail)) && (
        <div className="mt-2 flex flex-col gap-2 border-t border-neutral-100 pt-4">
          {onRail ? (
            <Button quiet disabled={busy} onClick={() => run(() => api.status(code, { rail: false }))}>Take off the rail</Button>
          ) : (
            <>
              {piece.status === 'draft' && (
                <label className="flex h-11 items-center gap-3 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-neutral-900" checked={wantRail} onChange={(e) => toggleRail(e.target.checked)} />
                  Put on the rail
                </label>
              )}
              {!piece.side && (askSide || (piece.status === 'draft' && wantRail)) && (
                <div role="alert" className="flex flex-col gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  This jacket has no side photo. Jackets on the rail hang side-on, so it needs one first.
                  <Button disabled={busy} onClick={addSide}>Add a side photo</Button>
                </div>
              )}
              {full && piece.side && (piece.status === 'live' || wantRail) && (
                <label className="text-sm">The rail is full. Which one comes down?
                  <select value={replace} onChange={(e) => setReplace(e.target.value)} className="mt-1 h-12 w-full rounded-lg border border-neutral-300 bg-white px-3 text-base">
                    <option value="">Pick a jacket</option>
                    {rail.map((p) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}
                  </select>
                </label>
              )}
              {piece.status === 'live' && (
                <Button quiet disabled={busy} onClick={() => (!piece.side ? setAskSide(true) : full && !replace ? setError('Pick a jacket to replace.') : run(() => api.status(code, railChange())))}>Put on the rail</Button>
              )}
            </>
          )}
        </div>
      )}
      {piece.status === 'live' && (
        <button type="button" disabled={busy} onClick={() => confirm(`Remove ${code} from the site without marking it sold? Customers won't see it any more.`) && run(() => api.status(code, { status: 'removed' }), '#/')} className="mt-auto h-11 text-sm text-red-700">
          Remove from site
        </button>
      )}
      {piece.status === 'draft' && (
        <button type="button" disabled={busy} onClick={() => confirm(`Delete ${code} and its photos? This can't be undone.`) && run(() => api.remove(code), '#/')} className="mt-auto h-11 text-sm text-red-700">
          Delete draft
        </button>
      )}
    </Screen>
  )
}
