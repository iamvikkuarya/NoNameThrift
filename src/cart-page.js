// The cart page. Only codes are stored in the browser; what each costs and whether it is left comes from the server.
import { buyerToken, onCartChange, parseCart, removeFromCart } from './cart.js'

const $ = (id) => document.getElementById(id)
const rupees = (n) => `₹${n.toLocaleString('en-IN')}`
const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children.filter(Boolean))
  return node
}

const BIN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>'

let stock // null if it couldn't be loaded

async function load() {
  try {
    const res = await fetch('/api/pieces', { signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(res.status)
    stock = await res.json()
  } catch {
    stock = null
  }
  draw()
}

function draw() {
  if (stock === undefined) return
  const codes = parseCart()
  const note = $('note')
  if (stock === null) {
    note.textContent = "Couldn't load your cart. Check your connection and refresh."
    note.hidden = false
    return
  }
  const found = codes.map((code) => ({ code, piece: stock.find((p) => p.code === code) }))
  $('items').replaceChildren(
    ...found.map(({ code, piece }) => {
      const gone = !piece || piece.sold
      const remove = el('button', { type: 'button', className: 'remove', innerHTML: BIN, onclick: () => removeFromCart(code) })
      remove.setAttribute('aria-label', `Remove ${piece?.name ?? code}`)
      return el(
        'li',
        { className: gone ? 'gone' : '' },
        piece && el('img', { src: `/${piece.front}`, alt: '' }),
        el(
          'div',
          {},
          el('strong', { textContent: piece?.name ?? code }),
          el('span', { textContent: gone ? 'Sold. Remove it to carry on.' : `${code} · size ${piece.size} · ${rupees(piece.price)}` }),
        ),
        remove,
      )
    }),
  )
  const buyable = found.length > 0 && found.every(({ piece }) => piece && !piece.sold)
  const total = buyable ? found.reduce((sum, { piece }) => sum + piece.price, 0) : 0
  const open = found.some(({ piece }) => piece?.pay) || stock.some((p) => p.pay)
  note.textContent = !found.length
    ? 'Your cart is empty.'
    : !open
      ? 'Online payment opens soon. Your cart is saved on this device.'
      : found.some(({ piece }) => piece?.held)
        ? "Someone is paying for something here. If that's you, tap Pay in the same browser."
        : ''
  note.hidden = !note.textContent
  $('total').hidden = !buyable
  $('sum').textContent = rupees(total)
  $('form').hidden = !buyable || !open
  $('pay').textContent = `Pay ${rupees(total)}`
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const button = $('pay')
  const error = $('error')
  const label = button.textContent
  button.disabled = true
  button.textContent = 'Opening payment…'
  error.hidden = true
  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codes: parseCart(), token: buyerToken(), ...Object.fromEntries(new FormData(e.target)) }),
      signal: AbortSignal.timeout(25000),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error)
    location.assign(data.redirectUrl)
  } catch (err) {
    error.textContent = err.name === 'Error' && err.message ? err.message : "Couldn't reach the shop. Check your connection and try again."
    error.hidden = false
    button.disabled = false
    button.textContent = label
    load() // something may have sold while the form was being filled in
  }
})

// back from the payment page the browser may show this page as it was left
addEventListener('pageshow', (e) => {
  if (!e.persisted) return
  $('pay').disabled = false
  load()
})
onCartChange(draw)
load()
