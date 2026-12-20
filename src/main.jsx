import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/big-shoulders'
import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
import './index.css'
import App from './App.jsx'

// Stock comes from the database.
async function loadStock() {
  const preview = new URLSearchParams(location.search).get('preview')
  try {
    const res = await fetch(`/api/pieces${preview ? `?preview=${encodeURIComponent(preview)}` : ''}`, {
      headers: preview ? { 'x-admin-key': localStorage.getItem('nnt-admin-key') ?? '' } : {},
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) throw new Error(res.status)
    // photo paths are from the site root, so they still load on a deeper address
    const root = (p) => p && `/${p}`
    return (await res.json()).map((p) => ({ ...p, front: root(p.front), back: root(p.back), side: root(p.side), closeup: root(p.closeup) }))
  } catch {
    return null
  }
}

function Offline() {
  return (
    <div className="flex min-h-svh flex-col items-start justify-center gap-5 px-5 md:px-10">
      <h1 className="font-display text-5xl font-extrabold uppercase leading-[0.88]">
        Couldn't load
        <span className="block text-red">the rail.</span>
      </h1>
      <p className="text-muted">Check your connection and try again.</p>
      <button type="button" onClick={() => location.reload()} className="h-12 border border-ink bg-white px-6 text-[13px] font-semibold uppercase tracking-[0.08em]">
        Try again
      </button>
    </div>
  )
}

// the request starts right away
const request = loadStock()
let early
request.then((stock) => (early = stock))

// Text drawn before its font arrives shows in a system font and then jumps. Wait for the
// fonts (they are preloaded), but never more than a couple of seconds. ₹ is in its own file.
const fonts = Promise.race([
  Promise.allSettled(
    ['800 1em "Big Shoulders Variable"', '400 1em "Poppins"', '600 1em "Poppins"'].map((f) => document.fonts.load(f, 'A₹')),
  ),
  new Promise((ok) => setTimeout(ok, 2500)),
])

function Root() {
  const [stock, setStock] = useState(() => early) // undefined: still loading, null: failed
  useEffect(() => {
    request.then(setStock)
  }, [])
  return stock === null ? <Offline /> : <App stock={stock} />
}

// A quick answer is waited for, so the shop is drawn once and nothing swaps in front of you.
// A slow one gets the headline and the bare rod while it loads.
const soon = Promise.race([request, new Promise((ok) => setTimeout(ok, 1500))])

Promise.all([fonts, soon]).then(() =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  ),
)
