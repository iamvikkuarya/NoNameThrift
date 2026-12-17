import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/big-shoulders'
import '@fontsource-variable/schibsted-grotesk'
import '@fontsource/fragment-mono/400.css'
import './index.css'
import App from './App.jsx'

// Stock comes from the database.
async function loadStock() {
  const preview = new URLSearchParams(location.search).get('preview')
  try {
    const res = await fetch(`api/pieces${preview ? `?preview=${encodeURIComponent(preview)}` : ''}`, {
      headers: preview ? { 'x-admin-key': localStorage.getItem('nnt-admin-key') ?? '' } : {},
      signal: AbortSignal.timeout(20000),
    })
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) throw new Error(res.status)
    return await res.json()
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

// the request starts right away, but the headline and the rod don't wait for it
const request = loadStock()

function Root() {
  const [stock, setStock] = useState() // undefined: still loading, null: failed
  useEffect(() => {
    request.then(setStock)
  }, [])
  return stock === null ? <Offline /> : <App stock={stock} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
