// The cart is just the piece codes, kept in this browser. Prices and stock are always asked of the server.
const KEY = 'nnt-cart'
const CHANGED = 'nnt-cart'

// as one string, so React can tell cheaply whether it changed
export function cartText() {
  try {
    return localStorage.getItem(KEY) ?? '[]'
  } catch {
    return '[]'
  }
}

export function parseCart(text = cartText()) {
  try {
    const list = JSON.parse(text)
    return Array.isArray(list) ? list.filter((c) => /^NN-\d+$/.test(c)) : []
  } catch {
    return []
  }
}

function save(codes) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set(codes)]))
  } catch {
    // storage switched off: the cart can't be kept
  }
  dispatchEvent(new Event(CHANGED))
}

// Tells the server a retry comes from the same browser. Not randomUUID: that is missing over plain http
let spare
export function buyerToken() {
  spare ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    if (!localStorage.getItem('nnt-buyer')) localStorage.setItem('nnt-buyer', spare)
    return localStorage.getItem('nnt-buyer')
  } catch {
    return spare
  }
}

// the cart panel listens for this
export const openCart = () => dispatchEvent(new Event('nnt-open-cart'))

export const addToCart = (code) => save([...parseCart(), code])
export const removeFromCart = (...codes) => save(parseCart().filter((c) => !codes.includes(c)))

// changes here, in another tab, or while this page was in the browser's back memory
export function onCartChange(fn) {
  const events = [CHANGED, 'storage', 'pageshow']
  events.forEach((e) => addEventListener(e, fn))
  return () => events.forEach((e) => removeEventListener(e, fn))
}
