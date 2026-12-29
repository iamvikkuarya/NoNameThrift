import { useCallback, useEffect, useRef, useState } from 'react'
import { api, getKey, setKey } from './api.js'
import { Button, Problem, Screen, Tabs, src } from './ui.jsx'
import { Photos } from './Photos.jsx'
import { Cutout } from './Cutout.jsx'
import { Align } from './Align.jsx'
import { Details } from './Details.jsx'
import { Review } from './Review.jsx'
import { Orders } from './Orders.jsx'
import { Reels } from './Reels.jsx'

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

  if (hash === '#/orders') return <Orders />
  if (hash === '#/reels') return <Reels />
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
  const inTab = (p) => (tab === 'live' ? p.status === 'live' || p.status === 'sold' || p.rail_position != null : tab === 'sold' ? p.status === 'sold' || p.status === 'removed' : p.status === tab)
  const shown = pieces.filter((p) => inTab(p) && `${p.code} ${p.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  // live jackets are split the way the site splits them, each in the order the site shows them
  const sections = {
    live: [
      // a sold jacket keeps its spot until it is removed
      ['Rail', shown.filter((p) => p.rail_position != null).sort((a, b) => a.rail_position - b.rail_position), 'rail'],
      ['The rest', shown.filter((p) => p.rail_position == null).sort(restOrder), 'rest'],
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
      right={<span className="flex"><a href="#/reels" className="flex h-11 items-center rounded-lg px-3 text-neutral-700 hover:bg-neutral-100">Reels</a><a href="#/orders" className="flex h-11 items-center rounded-lg px-3 text-neutral-700 hover:bg-neutral-100">Orders</a><button type="button" onClick={logOut} className="h-11 rounded-lg px-3 text-neutral-700 hover:bg-neutral-100">Log out</button></span>}
      footer={<Button onClick={add} disabled={busy}>Add a piece</Button>}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code" aria-label="Search pieces"
        className="h-11 rounded-lg border border-neutral-300 px-3 text-base md:w-80" />
      <Tabs value={tab} onChange={setTab} items={[['live', `Live ${count('live') + count('sold')}`], ['draft', `Drafts ${count('draft')}`], ['sold', `Sold & removed ${count('sold') + count('removed')}`]]} />
      </div>
      <Problem>{error}</Problem>
      {tab === 'live' && shown.length > 0 && (
        <p className="text-xs text-neutral-500 lg:text-sm">{q ? 'Clear the search to change the order.' : 'Drag ⠿ to set the order. Number 1 is far left on the rail and top left in The Rest.'}</p>
      )}
      {sections.map(([title, list, section]) => list.length > 0 && (
        <section key={title ?? tab} className="flex flex-col gap-3">
          {title && (
            <h2 className="mt-2 flex items-baseline justify-between text-sm font-medium">
              {title}
              <span className="font-normal text-neutral-500">{title === 'Rail' ? `${list.length}${q ? '' : '/8'}` : list.length}</span>
            </h2>
          )}
          {section ? (
            <Sortable section={section} list={list} locked={!!q} reload={reload} onError={setError} />
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {list.map((p) => <Row key={p.code} p={p} />)}
            </div>
          )}
        </section>
      ))}
      {!shown.length && <p className="py-6 text-center text-sm text-neutral-500">{q ? 'No matches.' : 'Nothing here.'}</p>}
    </Screen>
  )
}

// the same order the shop asks the database for
const restOrder = (a, b) => (a.rest_position ?? Infinity) - (b.rest_position ?? Infinity) || a.code.localeCompare(b.code, undefined, { numeric: true })

// Numbered cards that can be dragged (or moved with the arrow keys) into a new order.
function Sortable({ section, list, locked, reload, onError }) {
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
      await api.order(section, next)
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
    <ol className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {shown.map((p, i) => (
        <li key={p.code} data-sort={section} data-code={p.code}
          className={`flex min-w-0 items-center rounded-xl border ${dragging === p.code ? 'border-neutral-900 bg-neutral-100 ring-1 ring-neutral-900' : 'border-neutral-200'}`}>
          <span className="w-8 flex-none text-center text-base font-semibold tabular-nums">{i + 1}</span>
          <div className="min-w-0 flex-1"><Row p={p} bare /></div>
          <button type="button" disabled={locked} aria-disabled={saving} aria-label={`Move ${p.name || p.code}, now number ${i + 1}. Use the arrow keys.`}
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

// bare: no border of its own, for use inside a numbered card
function Row({ p, bare }) {
  return (
    <a href={`#/${p.code}/review`} className={`flex items-center gap-3 rounded-xl p-2 hover:bg-neutral-50 ${bare ? '' : 'border border-neutral-200'}`}>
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
      {!bare && <span aria-hidden="true" className="pr-1 text-neutral-400">›</span>}
    </a>
  )
}
