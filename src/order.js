// The page PhonePe sends the buyer back to. What happened is asked of our server, never read from the address.
import { removeFromCart } from './cart.js'

const id = new URLSearchParams(location.search).get('id')
const show = (title, text) => {
  document.getElementById('title').textContent = title
  document.getElementById('text').textContent = text
}
const SAYS = {
  paid: ['Payment received', "All yours. We'll send your order within 2 working days and message you on your mobile number."],
  refund: ['Already sold', 'Someone else got something in your order first. Your money will be refunded within 5 to 7 working days.'],
  failed: ['Payment not completed', 'The piece is not yours yet. If money left your account, contact us with the order number below.'],
  pending: ['Payment pending', "Your bank hasn't confirmed it yet. Refresh this page in a few minutes, and don't pay again."],
}

async function check(tries) {
  let order
  try {
    const res = await fetch(`/api/order/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(20000) })
    if (res.status === 404) return show('Order not found', 'Check the link, or contact us.')
    if (!res.ok) throw new Error(res.status)
    order = await res.json()
  } catch {
    if (tries > 0) return setTimeout(check, 3000, tries - 1)
    return show("Couldn't check", "Refresh in a minute. Don't pay again until you've checked with us.")
  }
  document.getElementById('detail').textContent = `${order.items.map((i) => `${i.name} (${i.code})`).join(', ')} · ₹${order.amount.toLocaleString('en-IN')} · Order ${id}`
  // left the payment page without paying: the way back to it
  if (order.payUrl) {
    const a = Object.assign(document.createElement('a'), { href: order.payUrl, textContent: 'Not paid yet? Finish paying' })
    document.getElementById('detail').append(document.createElement('br'), a)
  }
  if (order.status === 'paid') removeFromCart(...order.items.map((i) => i.code))
  show(...(SAYS[order.status] ?? SAYS.pending))
  if (order.status === 'pending' && tries > 0) setTimeout(check, 3000, tries - 1)
}

if (id) check(20)
else show('Order not found', 'Check the link, or contact us.')
