import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { buyerToken, cartText, onCartChange, parseCart, removeFromCart } from '../cart.js'

const rupees = (n) => `₹${n.toLocaleString('en-IN')}`
const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2'
// 16px: anything smaller makes iPhone zoom the page when a box is tapped
const box = `w-full min-h-12 border border-ink bg-white px-3 py-2.5 text-base ${ring}`

const FIELDS = [
  ['Your name', { name: 'name', autoComplete: 'name', maxLength: 80 }],
  ['Mobile number', { name: 'phone', type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: 16 }],
  ['Full address, with city and state', { name: 'address', rows: 3, autoComplete: 'street-address', maxLength: 500 }],
  ['Pincode', { name: 'pincode', inputMode: 'numeric', autoComplete: 'postal-code', maxLength: 6 }],
]

// The cart, sliding in from the right over whatever is open. A native dialog, so it sits above the
// product page, holds focus and closes on Escape by itself. It is a history entry, so Back closes it.
export function CartDrawer() {
  const dialog = useRef(null)
  const [opening, setOpening] = useState(0) // each opening gets a fresh cart; it stays while the panel slides away
  const leaving = useRef(false)
  const pressed = useRef(null)

  useEffect(() => {
    const show = () => {
      if (dialog.current.open) return
      dialog.current.showModal()
      setOpening((n) => n + 1)
    }
    const hide = () => dialog.current.close()
    const onOpen = () => {
      if (dialog.current.open) return
      history.pushState({ ...history.state, cart: true }, '')
      show()
    }
    const onPop = (e) => {
      leaving.current = false
      if (e.state?.cart) show()
      else hide()
    }
    addEventListener('nnt-open-cart', onOpen)
    addEventListener('popstate', onPop)
    // old /cart links land here
    if (new URLSearchParams(location.search).has('cart')) {
      history.replaceState(history.state, '', '/')
      onOpen()
    }
    return () => {
      removeEventListener('nnt-open-cart', onOpen)
      removeEventListener('popstate', onPop)
    }
  }, [])

  // closing gives back the history entry that opening added; popstate then shuts the panel.
  // Only once: a double tap would otherwise go back twice, past the page underneath.
  const close = () => {
    if (leaving.current || !history.state?.cart) return
    leaving.current = true
    history.back()
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="cart-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      // a browser may shut it anyway on a second Escape
      onClose={close}
      // a text selection dragged out of a box ends on the backdrop: only a press that began there closes
      onPointerDown={(e) => (pressed.current = e.target)}
      onClick={(e) => e.target === e.currentTarget && pressed.current === e.currentTarget && close()}
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-md translate-x-full overflow-y-auto overscroll-contain bg-paper p-0 text-ink transition-[translate,overlay,display] transition-discrete duration-300 ease-out backdrop:bg-ink/50 open:translate-x-0 motion-reduce:transition-none starting:open:translate-x-full"
    >
      <div className="flex min-h-full flex-col gap-4 px-5 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id="cart-title" className="font-display text-4xl font-extrabold uppercase leading-none">Your cart</h2>
          <button type="button" autoFocus onClick={close} className={`h-11 border border-ink bg-white px-4 text-sm font-medium ${ring}`}>
            Close
          </button>
        </div>
        {opening > 0 && <Cart key={opening} dialog={dialog} onClose={close} />}
      </div>
    </dialog>
  )
}

// Only codes are stored in the browser; what each costs and whether it is left comes from the server.
function Cart({ dialog, onClose }) {
  const codes = parseCart(useSyncExternalStore(onCartChange, cartText))
  const [stock, setStock] = useState() // null if it couldn't be loaded
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const alive = useRef(true)

  const load = async () => {
    let next = null
    try {
      const res = await fetch('/api/pieces', { signal: AbortSignal.timeout(20000) })
      if (res.ok) next = await res.json()
    } catch {
      // shown below
    }
    // a reload that fails keeps what was already there, and what was typed with it
    if (alive.current) setStock((old) => next ?? old ?? null)
  }

  useEffect(() => {
    alive.current = true
    load()
    // back from the payment page the browser may show this page as it was left
    const back = (e) => {
      if (!e.persisted) return
      setBusy(false)
      load()
    }
    addEventListener('pageshow', back)
    return () => {
      alive.current = false
      removeEventListener('pageshow', back)
    }
  }, [])

  if (stock === undefined) return <p className="text-sm">Loading…</p>
  if (stock === null) return <p className="text-sm">Couldn't load your cart. Check your connection and refresh.</p>

  const found = codes.map((code) => ({ code, piece: stock.find((p) => p.code === code) }))
  const buyable = found.length > 0 && found.every(({ piece }) => piece && !piece.sold)
  const total = buyable ? found.reduce((sum, { piece }) => sum + piece.price, 0) : 0
  const payOn = found.some(({ piece }) => piece?.pay) || stock.some((p) => p.pay)
  const note = !found.length
    ? 'Your cart is empty.'
    : !payOn
      ? 'Online payment opens soon. Your cart is saved on this device.'
      : found.some(({ piece }) => piece?.held)
        ? "Someone is paying for something here. If that's you, tap Pay in the same browser."
        : ''

  const pay = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codes: parseCart(), token: buyerToken(), ...Object.fromEntries(new FormData(e.target)) }),
        signal: AbortSignal.timeout(25000),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      // the cart was closed while we waited: they changed their mind
      if (!dialog.current?.open) return setBusy(false)
      location.assign(data.redirectUrl)
    } catch (err) {
      setError(err.name === 'Error' && err.message ? err.message : "Couldn't reach the shop. Check your connection and try again.")
      setBusy(false)
      load() // something may have sold while the form was being filled in
    }
  }

  return (
    <>
      <p className="text-sm empty:hidden" aria-live="polite">{note}</p>
      {found.length > 0 && (
        <ul className="border-t border-ink/15">
          {found.map(({ code, piece }) => {
            const gone = !piece || piece.sold
            return (
              <li key={code} className="flex items-center gap-3 border-b border-ink/15 py-3">
                {piece && <img src={`/${piece.front}`} alt="" className={`h-[72px] w-16 flex-none object-contain ${gone ? 'opacity-35' : ''}`} />}
                <div className="min-w-0 flex-1 text-sm">
                  <strong className="block">{piece?.name ?? 'This piece'}</strong>
                  <span className={gone ? 'text-red' : ''}>{gone ? 'Sold. Remove it to carry on.' : `Size ${piece.size} · ${rupees(piece.price)}`}</span>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${piece?.name ?? 'this piece'}`}
                  onClick={() => removeFromCart(code)}
                  className={`grid size-11 flex-none place-items-center border border-ink/20 bg-white hover:border-ink hover:bg-ink hover:text-paper ${ring}`}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
                  </svg>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {buyable && (
        <p className="flex items-baseline justify-between text-sm">
          <span>Total, shipping free</span>
          <strong className="font-display text-3xl font-extrabold">{rupees(total)}</strong>
        </p>
      )}
      {buyable && payOn && (
        <form onSubmit={pay} className="grid gap-4">
          {FIELDS.map(([text, props]) => {
            const Tag = props.rows ? 'textarea' : 'input'
            return (
              <label key={props.name} className="grid gap-1.5 text-sm">
                {text}
                <Tag {...props} required className={box} />
              </label>
            )
          })}
          {error && <p role="alert" className="text-sm font-bold">{error}</p>}
          <button type="submit" disabled={busy} className={`min-h-12 bg-red text-[13px] font-semibold uppercase tracking-[0.08em] disabled:opacity-50 ${ring}`}>
            {busy ? 'Opening payment…' : `Pay ${rupees(total)}`}
          </button>
          <p className="text-sm">
            No returns or exchanges, unless we send the wrong product. By paying you agree to our{' '}
            <a href="/terms" target="_blank" className="underline">terms</a> and{' '}
            <a href="/refunds" target="_blank" className="underline">returns policy</a>.
          </p>
        </form>
      )}
      <button type="button" onClick={onClose} className={`min-h-11 w-fit text-sm underline ${ring}`}>
        Keep shopping
      </button>
    </>
  )
}
