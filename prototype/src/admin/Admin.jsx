import { useCallback, useEffect, useState } from 'react'
import { api, getKey, setKey } from './api.js'
import { Button, Problem, Screen, Tabs, src } from './ui.jsx'
import { Photos } from './Photos.jsx'
import { Cutout } from './Cutout.jsx'
import { Align } from './Align.jsx'
import { Details } from './Details.jsx'
import { Review } from './Review.jsx'

const STEPS = { photos: Photos, cutout: Cutout, align: Align, details: Details, review: Review }

export function Admin() {
  const [hash, setHash] = useState(location.hash)
  const [pieces, setPieces] = useState(null)
  const [locked, setLocked] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const on = () => setHash(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])

  const reload = useCallback(async () => {
    try {
      setPieces(await api.list())
      setLocked(false)
      setError('')
    } catch (e) {
      if (e.status === 401) {
        if (getKey()) setError(e.message)
        setKey(null)
        setLocked(true)
      } else setError(e.message)
    }
  }, [])
  useEffect(() => {
    if (!locked) reload()
  }, [locked, reload])

  // Back/Forward can bring this page out of the browser's memory without asking the
  // server, including after logging out. Load it for real so the login is checked.
  useEffect(() => {
    const on = (e) => {
      if (!e.persisted) return
      document.documentElement.style.visibility = 'hidden'
      location.reload()
    }
    addEventListener('pageshow', on)
    return () => removeEventListener('pageshow', on)
  }, [])

  // the key was changed or revoked while we were in here
  useEffect(() => {
    addEventListener('nnt-unauthorised', reload)
    return () => removeEventListener('nnt-unauthorised', reload)
  }, [reload])

  const patch = useCallback((p) => setPieces((all) => all.map((x) => (x.code === p.code ? p : x))), [])

  if (locked) return <Login error={error} onDone={() => setLocked(false)} />
  if (!pieces)
    return (
      <Screen title="Inventory">
        <Problem>{error}</Problem>
        {error ? <Button onClick={reload}>Try again</Button> : <p className="text-sm text-neutral-500">Loading…</p>}
      </Screen>
    )

  const [, code, step] = hash.match(/^#\/(NN-\d+)\/(\w+)/) || []
  const piece = pieces.find((p) => p.code === code)
  const Step = STEPS[step]
  if (piece && Step) return <Step key={`${code}/${step}`} piece={piece} pieces={pieces} patch={patch} reload={reload} />
  return <Inventory pieces={pieces} reload={reload} />
}

function Login({ error, onDone }) {
  const [value, setValue] = useState('')
  return (
    <Screen title="Admin">
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (value.trim()) { setKey(value.trim()); onDone() } }}>
        <label className="text-sm">
          Admin key
          <input type="password" value={value} onChange={(e) => setValue(e.target.value)} autoFocus
            className="mt-1 h-12 w-full rounded-lg border border-neutral-300 px-3 text-base" />
        </label>
        <Problem>{error}</Problem>
        <Button type="submit">Open</Button>
      </form>
    </Screen>
  )
}

async function logOut() {
  if (!confirm('Log out of the admin?')) return
  setKey(null)
  // on the live site the session belongs to Cloudflare Access; locally it's just the saved key
  const viaAccess = await fetch('/cdn-cgi/access/get-identity')
    .then((r) => r.ok && r.headers.get('content-type')?.includes('json'), () => false)
  if (viaAccess) {
    // replace, so Back doesn't lead to the admin
    document.documentElement.style.visibility = 'hidden'
    location.replace('/cdn-cgi/access/logout')
  } else location.reload()
}

function Inventory({ pieces, reload }) {
  const [tab, setTab] = useState('live')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const count = (s) => pieces.filter((p) => p.status === s).length
  const inTab = (p) => (tab === 'live' ? p.status === 'live' || p.rail_position != null : tab === 'sold' ? p.status === 'sold' || p.status === 'removed' : p.status === tab)
  const shown = pieces.filter((p) => inTab(p) && `${p.code} ${p.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  // live jackets are split the way the site splits them, rail in the order it hangs
  const sections = {
    live: [
      // a sold jacket keeps its spot on the rail until it is removed
      ['Rail', shown.filter((p) => p.rail_position != null).sort((a, b) => a.rail_position - b.rail_position)],
      ['The rest', shown.filter((p) => p.rail_position == null)],
    ],
    draft: [[null, shown]],
    sold: [
      ['On the site', shown.filter((p) => p.status === 'sold')],
      ['Removed', shown.filter((p) => p.status === 'removed')],
    ],
  }[tab]
  const add = async () => {
    setBusy(true)
    try {
      const p = await api.create()
      await reload()
      location.hash = `#/${p.code}/photos`
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Screen title="Inventory" width="lg"
      right={<button type="button" onClick={logOut} className="h-11 rounded-lg px-3 text-neutral-700 hover:bg-neutral-100">Log out</button>}
      footer={<Button onClick={add} disabled={busy}>Add a piece</Button>}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code"
        className="h-11 rounded-lg border border-neutral-300 px-3 text-base md:w-80" />
      <Tabs value={tab} onChange={setTab} items={[['live', `Live ${count('live')}`], ['draft', `Drafts ${count('draft')}`], ['sold', `Sold ${count('sold') + count('removed')}`]]} />
      </div>
      <Problem>{error}</Problem>
      {sections.map(([title, list]) => list.length > 0 && (
        <section key={title ?? tab} className="flex flex-col gap-3">
          {title && (
            <h2 className="mt-2 flex items-baseline justify-between text-sm font-medium">
              {title}
              <span className="font-normal text-neutral-500">{title === 'Rail' ? `${list.length}${q ? '' : '/8'}` : list.length}</span>
            </h2>
          )}
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => <Row key={p.code} p={p} />)}
          </div>
        </section>
      ))}
      {!shown.length && <p className="py-6 text-center text-sm text-neutral-500">{q ? 'No matches.' : 'Nothing here.'}</p>}
    </Screen>
  )
}

function Row({ p }) {
  return (
    <a href={`#/${p.code}/review`} className="flex items-center gap-3 rounded-xl border border-neutral-200 p-2 hover:bg-neutral-50">
      <span className="flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-lg bg-neutral-100">
        {p.front && <img src={src(p.front)} alt="" loading="lazy" className="h-full w-full object-contain" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{p.name || 'Untitled'}</span>
        <span className="block text-xs text-neutral-500">
          {[p.code, p.size, p.price && `₹${p.price.toLocaleString('en-IN')}`].filter(Boolean).join(' · ')}
        </span>
      </span>
      {p.status === 'sold' && <span className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-800">Sold</span>}
      <span aria-hidden="true" className="pr-1 text-neutral-400">›</span>
    </a>
  )
}
