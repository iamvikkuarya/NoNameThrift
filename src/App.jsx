import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BareRail, EmptyRail, Rail } from './components/Rail.jsx'
import { Rest } from './components/Rest.jsx'
import { Reels, useReels } from './components/Reels.jsx'
import { Detail } from './components/Detail.jsx'
import { Footer } from './components/Footer.jsx'
import { CartLink } from './components/CartButtons.jsx'
import { CartDrawer } from './components/CartDrawer.jsx'

// iOS animates its own back/forward swipe: by the time we hear about it, the other
// page is already on screen, so playing our animation on top of it looks broken.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const NONE = []
const INSTAGRAM = 'https://www.instagram.com/noname.thrift04/'

// After a reload nothing is open, and the browser must not jump the page to where it was
// scrolled before. A piece that was open leaves its history entry behind, so the first Back
// would only land on the same shop again: that one is passed straight through. (Stepping back
// while the page was still loading left iPhone Safari blank.)
history.scrollRestoration = 'manual'
let leftover = !!(history.state?.piece || history.state?.cart || history.state?.leftover)
if (leftover) history.replaceState({ leftover: true }, '')
addEventListener('popstate', (e) => {
  if (!leftover || e.state?.leftover) return
  leftover = false
  // the cart was open over a piece: Back shows that piece, and closing it must stop at the shop
  if (e.state?.piece) return
  history.back()
})

// The policy pages are real page loads, so Back may load the shop afresh: return to where it was.
// Storage can be blocked, and then even touching it throws.
addEventListener('pagehide', () => {
  try {
    sessionStorage.setItem('nnt-scroll', scrollY)
  } catch {
    // no storage: the place just isn't remembered
  }
})
let returnTo = 0
try {
  if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') returnTo = Number(sessionStorage.getItem('nnt-scroll'))
} catch {
  // as above
}

// Instagram's own glyph, in the button's text colour.
function InstagramGlyph() {
  return (
    <svg width="14" height="14" viewBox="33.9 33.9 196.8 196.8" fill="currentColor" aria-hidden="true">
      <path d="M132.345 33.973c-26.716 0-30.07.117-40.563.594-10.472.48-17.62 2.136-23.876 4.567-6.47 2.51-11.958 5.87-17.426 11.335-5.472 5.464-8.834 10.948-11.354 17.412-2.44 6.252-4.1 13.397-4.57 23.858-.47 10.486-.593 13.838-.593 40.535 0 26.697.119 30.037.594 40.522.482 10.465 2.14 17.609 4.57 23.859 2.515 6.465 5.876 11.95 11.346 17.414 5.466 5.468 10.955 8.834 17.42 11.345 6.26 2.431 13.41 4.088 23.881 4.567 10.493.477 13.844.594 40.559.594 26.719 0 30.061-.117 40.555-.594 10.472-.48 17.63-2.136 23.888-4.567 6.468-2.51 11.948-5.877 17.414-11.345 5.472-5.464 8.834-10.949 11.354-17.412 2.419-6.252 4.079-13.398 4.57-23.858.472-10.486.595-13.828.595-40.525s-.123-30.047-.594-40.533c-.492-10.465-2.152-17.608-4.57-23.858-2.521-6.466-5.883-11.95-11.355-17.414-5.472-5.468-10.944-8.827-17.42-11.335-6.271-2.431-13.424-4.088-23.897-4.567-10.493-.477-13.834-.594-40.558-.594zm-8.825 17.715c2.62-.004 5.542 0 8.825 0 26.266 0 29.38.094 39.752.565 9.591.438 14.797 2.04 18.264 3.385 4.591 1.782 7.864 3.912 11.305 7.352 3.443 3.44 5.575 6.717 7.362 11.305 1.346 3.46 2.951 8.663 3.388 18.247.47 10.363.573 13.475.573 39.71 0 26.233-.102 29.346-.573 39.709-.44 9.584-2.042 14.786-3.388 18.247-1.783 4.587-3.919 7.854-7.362 11.292-3.443 3.441-6.712 5.57-11.305 7.352-3.463 1.352-8.673 2.95-18.264 3.388-10.37.47-13.486.573-39.752.573-26.268 0-29.38-.102-39.751-.573-9.592-.443-14.797-2.044-18.267-3.39-4.59-1.781-7.87-3.911-11.313-7.352-3.443-3.44-5.574-6.709-7.362-11.298-1.346-3.461-2.95-8.663-3.387-18.247-.472-10.363-.566-13.476-.566-39.726s.094-29.347.566-39.71c.438-9.584 2.04-14.786 3.387-18.25 1.783-4.588 3.919-7.865 7.362-11.305 3.443-3.441 6.722-5.57 11.313-7.357 3.468-1.351 8.675-2.949 18.267-3.389 9.075-.41 12.592-.532 30.926-.553zm61.337 16.322c-6.518 0-11.805 5.277-11.805 11.792 0 6.512 5.287 11.796 11.805 11.796 6.517 0 11.804-5.284 11.804-11.796 0-6.513-5.287-11.796-11.805-11.796zm-52.512 13.782c-27.9 0-50.519 22.603-50.519 50.482 0 27.879 22.62 50.471 50.52 50.471s50.51-22.592 50.51-50.471c0-27.879-22.613-50.482-50.513-50.482zm0 17.715c18.11 0 32.792 14.67 32.792 32.767 0 18.096-14.683 32.767-32.792 32.767-18.11 0-32.791-14.671-32.791-32.767 0-18.098 14.68-32.767 32.791-32.767z" />
    </svg>
  )
}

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
  const reels = useReels()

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
  // picked from "More from The Rest": the open page changes piece, and Back still leads to the shop
  const swapPiece = useCallback((piece) => {
    history.replaceState({ piece: piece.code }, '')
    const id = ++nextId.current
    setViews((vs) => [...vs.filter((v) => v.closing && v.piece.code !== piece.code), { id, piece, from: null, swap: true, closing: false }])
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
    const onPop = (e) => {
      const view = viewsRef.current.find((v) => !v.closing)
      const code = e.state?.piece
      const drawn = e.hasUAVisualTransition
      const instant = IOS || !!drawn
      // an iPhone says false for its Back button: close as usual. Older ones don't say, so assume a swipe
      const how = IOS ? { swiped: drawn !== false } : { instant }
      if (view && view.piece.code !== code) closers.current.get(view.id)?.(how)
      else if (!view && code) {
        // Forward, back onto a piece
        const piece = all.find((p) => p.code === code)
        if (piece) openPiece(piece, instant)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [openPiece, all])

  // the page is only tall enough to scroll back once the grid and footer are in
  const complete = !loading && (railReady || !pieces.length)
  // someone who has started moving about is not to be pulled back to where they were
  useEffect(() => {
    if (!returnTo) return
    const moved = ['wheel', 'touchstart', 'keydown', 'pointerdown']
    const drop = () => {
      returnTo = 0
    }
    moved.forEach((e) => window.addEventListener(e, drop, { once: true, passive: true }))
    return () => moved.forEach((e) => window.removeEventListener(e, drop))
  }, [])
  useLayoutEffect(() => {
    // the reels sit above the grid, so the place isn't right until they are in
    if (!complete || !reels || !returnTo) return
    window.scrollTo(0, returnTo)
    returnTo = 0
  }, [complete, reels])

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
        <header data-above-rail className="flex items-center justify-between px-5 py-4 md:px-10 md:py-5 [@media(max-height:640px)]:!py-2.5">
          <div className="flex items-center gap-3">
            <span className="whitespace-nowrap font-display text-[length:clamp(18px,5.7vw,22px)] font-extrabold tracking-[0.09em] md:text-[28px]">
              NO NAME <span className="text-red">THRIFT</span>
            </span>
          </div>
          <div className="flex items-center gap-2 md:gap-3">
          <CartLink />
          <a
            href={INSTAGRAM}
            target="_blank"
            rel="noopener noreferrer"
            className="relative inline-flex h-9 items-center gap-1.5 bg-ink px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-paper outline-none transition duration-200 before:absolute before:-inset-1 hover:bg-red hover:text-ink focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.96] md:h-11 md:px-4 md:text-[13px]"
          >
            <InstagramGlyph />
            <span className="max-[430px]:sr-only">Instagram</span>
          </a>
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-center py-5 [@media(max-height:640px)]:!py-2.5">
          <div data-above-rail className="px-5 text-center md:px-10">
            <h1 className="[@media(max-height:500px)]:!text-2xl font-display text-[min(2.625rem,11.2vw)] font-extrabold uppercase leading-[0.86] md:text-7xl md:[@media(max-height:640px)]:!text-5xl">
              Limited pieces.
              <span className="block text-red [@media(max-height:500px)]:ml-2 [@media(max-height:500px)]:inline">No repeats.</span>
            </h1>
            <p className="mt-3 type-label text-muted [@media(max-height:640px)]:hidden">One of one. Once it's gone, it's gone.</p>
          </div>
          <div className="mt-4 md:mt-5 [@media(max-height:640px)]:!mt-2">
            {loading ? (
              <EmptyRail />
            ) : pieces.length > 0 ? (
              <Rail pieces={pieces} onReady={onRailReady} openCode={open?.piece.code} hiddenCodes={views.map((v) => v.piece.code)} onOpen={openPiece} geometry={railGeometry} />
            ) : (
              <BareRail>
                <p className="type-label font-semibold">{rest.length > 0 ? 'The rail is empty right now.' : 'The next drop is on its way.'}</p>
                <p className="mt-1 type-label text-muted">{rest.length > 0 ? 'Scroll for the rest.' : 'New pieces show up on Instagram first.'}</p>
                {rest.length === 0 && (
                  <a
                    href={INSTAGRAM}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex h-11 items-center gap-2 bg-red px-5 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink outline-none transition duration-200 hover:bg-ink hover:text-paper focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.96] [@media(max-height:640px)]:mt-2"
                  >
                    <InstagramGlyph />
                    Follow for drops
                  </a>
                )}
              </BareRail>
            )}
          </div>
        </main>
        </div>

        {complete && (
          <>
            {reels && <Reels reels={reels} covered={!!open} />}
            <Rest pieces={rest} hiddenCodes={views.map((v) => v.piece.code)} onOpen={openPiece} geometry={restGeometry} />
            <Footer hasRest={rest.length > 0} />
          </>
        )}
      </div>

      {views.map((v) => (
        <Detail
          key={v.id}
          id={v.id}
          instant={v.instant}
          swap={v.swap}
          rest={rest}
          onSwap={swapPiece}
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

      <CartDrawer />
    </>
  )
}
