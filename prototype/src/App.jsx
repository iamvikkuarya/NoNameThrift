import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EmptyRail, Rail } from './components/Rail.jsx'
import { Rest } from './components/Rest.jsx'
import { Detail } from './components/Detail.jsx'
import { Footer } from './components/Footer.jsx'

// iOS animates its own back/forward swipe: by the time we hear about it, the other
// page is already on screen, so playing our animation on top of it looks broken.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const NONE = []

export default function App({ stock }) {
  const loading = !stock
  const all = stock ?? NONE
  // the grid and its photos wait until the rail has what it needs, so they don't compete
  const [railReady, setRailReady] = useState(false)
  const onRailReady = useCallback(() => setRailReady(true), [])
  // Hero pieces hang on the rail; the rest of the stock sits in the grid below it.
  const pieces = useMemo(() => all.filter((p) => p.hero), [all])
  const rest = useMemo(() => all.filter((p) => !p.hero), [all])
  // Usually zero or one. A closing view stays mounted until its piece has landed on
  // the rail, so opening another piece meanwhile doesn't cut its flight short.
  const [views, setViews] = useState([])
  const viewsRef = useRef(views)
  viewsRef.current = views
  const nextId = useRef(0)
  const flights = useRef(new Map())
  const closers = useRef(new Map())
  const railGeometry = useRef(null)
  const restGeometry = useRef(null)
  const geometry = useRef((code, home) => railGeometry.current?.(code, home) || restGeometry.current?.(code, home))
  const open = views.find((v) => !v.closing)

  const openPiece = useCallback((piece, instant = false) => {
    const now = viewsRef.current
    if (now.some((v) => !v.closing)) return
    // the same piece, still on its way home: the new view takes over from mid-air
    const same = now.find((v) => v.piece.code === piece.code)
    const from = same ? flights.current.get(same.id)?.() : null
    // an open piece is a history entry, so the browser's Back closes it
    if (history.state?.piece !== piece.code) history.pushState({ piece: piece.code }, '')
    const id = ++nextId.current
    setViews((vs) => [...vs.filter((v) => v.piece.code !== piece.code), { id, piece, from, instant, closing: false }])
  }, [])
  const setCovered = useCallback((id, covered) => {
    setViews((vs) => (vs.some((v) => v.id === id && !!v.covered !== covered) ? vs.map((v) => (v.id === id ? { ...v, covered } : v)) : vs))
  }, [])
  const startClosing = useCallback((id) => {
    setViews((vs) => vs.map((v) => (v.id === id ? { ...v, closing: true } : v)))
  }, [])

  const closed = useCallback((id) => {
    const code = viewsRef.current.find((v) => v.id === id)?.piece.code
    setViews((vs) => vs.filter((v) => v.id !== id))
    // wait for the background to stop being inert before handing focus back
    requestAnimationFrame(() => {
      if (viewsRef.current.some((v) => !v.closing)) return
      geometry.current?.(code)?.focus()
    })
  }, [])

  useEffect(() => {
    // after a reload nothing is open, whatever the old history entry says
    if (history.state?.piece) history.replaceState(null, '')
    const onPop = (e) => {
      const view = viewsRef.current.find((v) => !v.closing)
      const code = e.state?.piece
      const instant = IOS || !!e.hasUAVisualTransition
      if (view && view.piece.code !== code) closers.current.get(view.id)?.({ instant })
      else if (!view && code) {
        // Forward, back onto a piece
        const piece = all.find((p) => p.code === code)
        if (piece) openPiece(piece, instant)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [openPiece, all])

  const locked = views.length > 0
  useLayoutEffect(() => {
    if (!locked) return
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = ''
    }
  }, [locked])

  return (
    <>
      {/* Hidden once a piece fully covers it: iOS Safari doesn't let a fixed overlay reach
          under its status bar and toolbar, so the page would show through there. */}
      <div inert={!!open} className={`overflow-x-clip ${views.some((v) => v.covered) ? 'invisible' : ''}`}>
        <div className="flex min-h-[92svh] flex-col max-md:min-h-[100svh]">
        <header className="flex items-center justify-between px-5 py-4 md:px-10 md:py-5 [@media(max-height:640px)]:!py-2.5">
          <div className="flex items-center gap-3">
            <span className="font-display text-lg font-extrabold tracking-[0.14em] md:text-xl">
              NO NAME <span className="text-red">THRIFT</span>
            </span>
          </div>
          <a
            href="https://www.instagram.com/noname.thrift04/"
            target="_blank"
            rel="noopener noreferrer"
            className="relative inline-flex h-9 items-center border border-ink bg-white px-3 text-[10px] before:absolute before:-inset-1 md:h-11 md:px-4 md:text-xs font-semibold uppercase tracking-[0.08em] outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
          >
            Instagram
          </a>
        </header>

        <main className="flex flex-1 flex-col justify-center py-5 [@media(max-height:640px)]:!py-2.5">
          <div className="px-5 md:px-10">
            <h1 className="font-display text-[min(2.625rem,11.2vw)] font-extrabold uppercase leading-[0.86] md:text-7xl md:[@media(max-height:640px)]:!text-5xl">
              Limited pieces.
              <span className="block text-red">No repeats.</span>
            </h1>
            <p className="mt-3 type-label text-muted [@media(max-height:640px)]:hidden">One of one. Once it's gone, it's gone.</p>
          </div>
          <div className="mt-4 md:mt-5 [@media(max-height:640px)]:!mt-2">
            {loading ? (
              <EmptyRail />
            ) : pieces.length > 0 ? (
              <Rail pieces={pieces} onReady={onRailReady} openCode={open?.piece.code} hiddenCodes={views.map((v) => v.piece.code)} onOpen={openPiece} geometry={railGeometry} />
            ) : (
              <p className="px-5 type-label text-muted md:px-10">
                {rest.length > 0 ? 'Nothing on the rail right now · scroll for the rest' : 'Nothing on the rail right now · new pieces soon'}
              </p>
            )}
          </div>
        </main>
        </div>

        {!loading && (railReady || !pieces.length) && (
          <>
            <Rest pieces={rest} hiddenCodes={views.map((v) => v.piece.code)} onOpen={openPiece} geometry={restGeometry} />
            <Footer />
          </>
        )}
      </div>

      {views.map((v) => (
        <Detail
          key={v.id}
          id={v.id}
          instant={v.instant}
          piece={v.piece}
          from={v.from}
          closing={v.closing}
          flights={flights}
          closers={closers}
          geometry={geometry}
          onClosing={startClosing}
          onCovered={setCovered}
          onClosed={closed}
        />
      ))}
    </>
  )
}
