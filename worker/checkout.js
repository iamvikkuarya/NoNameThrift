// Orders. Every piece is one of a kind, so starting to pay holds the whole cart for a few minutes,
// and only PhonePe's own answer (never the buyer's browser) can mark it paid.
import { configured, createPayment, paymentStatus } from './phonepe.js'

const PAY_SECONDS = 600
const HOLD_MS = (PAY_SECONDS + 60) * 1000
// per IP address, which many phones on one mobile network share
const HOLDS_PER_IP = 6
const HELD_PIECES_PER_IP = 16
const MAX_ITEMS = 8
// an order's piece numbers are stored as a JSON list
const IN_CART = 'num IN (SELECT value FROM json_each(?2))'
const OPEN = "('pending', 'failed')"

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, error) => json({ error }, status)
const codeFor = (n) => `NN-${String(n).padStart(3, '0')}`

export const ORDERS_TABLE = `CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, pieces TEXT NOT NULL, amount INTEGER NOT NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, pincode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created INTEGER NOT NULL,
  paid_at INTEGER, shipped_at INTEGER, txn TEXT, ip TEXT, url TEXT, token TEXT)`

function readBuyer(body) {
  const text = (v, max) => String(v ?? '').trim().slice(0, max)
  const b = {
    name: text(body.name, 80),
    phone: text(body.phone, 20).replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0)/, ''),
    address: text(body.address, 500),
    pincode: text(body.pincode, 10),
  }
  if (b.name.length < 2) return { error: 'Enter your name.' }
  if (!/^[6-9]\d{9}$/.test(b.phone)) return { error: 'Enter a 10-digit mobile number.' }
  if (b.address.length < 10) return { error: 'Enter your full address.' }
  if (!/^[1-9]\d{5}$/.test(b.pincode)) return { error: 'Enter a 6-digit pincode.' }
  return b
}

// Ask PhonePe where an order stands and write that down. Returns the order's status.
export async function settle(env, order) {
  if (order.status !== 'pending' && order.status !== 'failed') return order.status
  const db = env.DB
  const data = await paymentStatus(env, order.id)
  const now = Date.now()
  if (data.state === 'COMPLETED') {
    if (data.amount !== order.amount) throw new Error(`Order ${order.id}: paid amount differs`)
    const txn = data.paymentDetails?.[0]?.transactionId ?? null
    const count = JSON.parse(order.pieces).length
    // together, so two checks arriving at once can't sell it twice. All of the cart or none of it
    await db.batch([
      db.prepare(`UPDATE pieces SET status = 'sold', held_until = NULL, held_by = ?1
        WHERE ${IN_CART} AND EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND status IN ${OPEN})
        AND (SELECT COUNT(*) FROM pieces WHERE ${IN_CART} AND status = 'live' AND (held_by = ?1 OR held_until IS NULL OR held_until < ?3)) = ?4`)
        .bind(order.id, order.pieces, now, count),
      // paid for something that is no longer ours to give: that money goes back
      db.prepare(`UPDATE orders SET paid_at = ?3, txn = ?4, ip = NULL,
        status = CASE WHEN (SELECT COUNT(*) FROM pieces WHERE ${IN_CART} AND status != 'live' AND held_by = ?1) = ?5 THEN 'paid' ELSE 'refund' END
        WHERE id = ?1 AND status IN ${OPEN}`).bind(order.id, order.pieces, now, txn, count),
    ])
  } else if (data.state === 'FAILED') {
    await db.batch([
      db.prepare("UPDATE orders SET status = 'failed', ip = NULL WHERE id = ? AND status = 'pending'").bind(order.id),
      release(db, order.id),
    ])
  }
  return (await db.prepare('SELECT status FROM orders WHERE id = ?').bind(order.id).first()).status
}

const release = (db, id) => db.prepare('UPDATE pieces SET held_until = NULL, held_by = NULL WHERE held_by = ? AND status = \'live\'').bind(id)

async function start(request, env, url) {
  if (!configured(env)) return fail(503, "Online payment isn't switched on yet.")
  const ip = request.headers.get('cf-connecting-ip') || 'local'
  if (env.CHECKOUT_LIMIT && !(await env.CHECKOUT_LIMIT.limit({ key: ip })).success)
    return fail(429, 'Too many tries. Wait a minute and try again.')
  const body = await request.json().catch(() => null)
  // made by the buyer's browser: a phone number alone proves nothing
  const token = /^[0-9a-f]{32}$/.test(body?.token) ? body.token : ''
  const codes = Array.isArray(body?.codes) ? [...new Set(body.codes)] : []
  const nums = codes.map((code) => Number(/^NN-(\d+)$/.exec(code)?.[1]))
  if (!nums.length || !nums.every(Boolean)) return fail(400, 'Your cart is empty.')
  if (nums.length > MAX_ITEMS) return fail(400, `You can buy up to ${MAX_ITEMS} pieces at a time.`)
  const list = JSON.stringify(nums.sort((a, b) => a - b))
  const buyer = readBuyer(body)
  if (buyer.error) return fail(400, buyer.error)
  const db = env.DB
  const load = async () => (await db.prepare('SELECT * FROM pieces WHERE num IN (SELECT value FROM json_each(?))').bind(list).all()).results
  const gone = () => fail(409, 'Something in your cart has been sold. Remove it and try again.')

  let pieces = await load()
  if (pieces.length !== nums.length || pieces.some((p) => p.status !== 'live' || !p.price)) return gone()

  // payments already started on these pieces, or by this browser
  const { results: earlier } = await db.prepare(`SELECT * FROM orders WHERE status = 'pending' AND (
    id IN (SELECT held_by FROM pieces WHERE num IN (SELECT value FROM json_each(?1)))
    OR (token = ?2 AND ?2 != '' AND id IN (SELECT held_by FROM pieces WHERE held_until > ?3)))`).bind(list, token, Date.now()).all()
  for (const old of earlier) {
    const mine = token !== '' && old.token === token
    const running = old.created > Date.now() - HOLD_MS
    // someone else's payment that is still running is left alone
    if (running && !mine) continue
    // ran out without ever getting a payment page: nothing can have been paid, so nothing to ask
    if (!running && !old.url) {
      await db.batch([db.prepare("UPDATE orders SET status = 'failed', ip = NULL WHERE id = ? AND status = 'pending'").bind(old.id), release(db, old.id)])
      continue
    }
    // if PhonePe can't be reached, hold back; but not for ever, or one bad order would lock the piece
    const state = await settle(env, old).catch((e) => {
      console.error(e.message)
      // no answer at all, or "try later". Any other reply would be the same next time
      const passing = e.status >= 500 || e.status === 429 || ['TypeError', 'TimeoutError', 'AbortError'].includes(e.name)
      return passing && old.created > Date.now() - 86400000 ? 'unknown' : old.status
    })
    if (state === 'paid') {
      if (mine && old.pieces === list) return fail(409, 'You have already paid for this.')
      continue
    }
    if (!running) {
      if (state === 'unknown') return fail(502, "Couldn't check your cart just now. Try again in a minute.")
      continue
    }
    // back from the payment page without paying, with the same cart: the same page again
    if (old.pieces === list && old.url && (state === 'pending' || state === 'unknown')) {
      await db.prepare('UPDATE orders SET name = ?, phone = ?, address = ?, pincode = ? WHERE id = ?').bind(buyer.name, buyer.phone, buyer.address, buyer.pincode, old.id).run()
      return json({ redirectUrl: old.url })
    }
    // they changed the cart: let go of the old hold so the new one can be made
    await release(db, old.id).run()
  }

  pieces = await load()
  if (pieces.some((p) => p.status !== 'live')) return gone()
  const now = Date.now()
  const { n, held: holding } = await db.prepare('SELECT COUNT(DISTINCT o.id) AS n, COUNT(*) AS held FROM pieces p JOIN orders o ON o.id = p.held_by WHERE p.held_until > ? AND o.ip = ?').bind(now, ip).first()
  if (n >= HOLDS_PER_IP || holding + nums.length > HELD_PIECES_PER_IP) return fail(429, 'You already have payments open. Finish one, or try again in a few minutes.')

  const id = `NNT-${crypto.randomUUID().replaceAll('-', '')}`
  const total = pieces.reduce((sum, p) => sum + p.price, 0)
  const amount = total * 100
  const [held] = await db.batch([
    // every piece or none, and only at the prices just added up
    db.prepare(`UPDATE pieces SET held_until = ?4, held_by = ?1 WHERE ${IN_CART}
      AND (SELECT COUNT(*) FROM pieces WHERE ${IN_CART} AND status = 'live' AND (held_until IS NULL OR held_until < ?3)) = ?5
      AND (SELECT SUM(price) FROM pieces WHERE ${IN_CART}) = ?6`).bind(id, list, now, now + HOLD_MS, nums.length, total),
    db.prepare(`INSERT INTO orders (id, pieces, amount, name, phone, address, pincode, created, ip, token)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?11 WHERE (SELECT COUNT(*) FROM pieces WHERE ${IN_CART} AND held_by = ?1) = ?10`)
      .bind(id, list, amount, buyer.name, buyer.phone, buyer.address, buyer.pincode, now, ip, nums.length, token),
  ])
  if (!held.meta.changes) return fail(409, 'Someone is paying for something in your cart. Try again in a few minutes.')

  try {
    const redirectUrl = await createPayment(env, {
      id,
      amount,
      seconds: PAY_SECONDS,
      message: `No Name Thrift ${nums.map(codeFor).join(', ')}`,
      redirectUrl: `${url.origin}/order?id=${id}`,
    })
    await db.prepare('UPDATE orders SET url = ? WHERE id = ?').bind(redirectUrl, id).run()
    return json({ redirectUrl })
  } catch (e) {
    console.error(e.message)
    await db.batch([
      db.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").bind(id),
      release(db, id),
    ])
    return fail(502, "Couldn't reach the payment page. Nothing was charged. Try again.")
  }
}

async function status(env, id) {
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first()
  if (!order) return fail(404, 'No such order.')
  let state = order.status
  try {
    state = await settle(env, order)
  } catch (e) {
    console.error(e.message)
  }
  const nums = JSON.parse(order.pieces)
  const { results } = await env.DB.prepare('SELECT num, name, held_by, held_until FROM pieces WHERE num IN (SELECT value FROM json_each(?))').bind(order.pieces).all()
  const stillHeld = results.length === nums.length && results.every((p) => p.held_by === id && p.held_until > Date.now())
  const payUrl = state === 'pending' && stillHeld ? order.url : undefined
  // no buyer details: the link to this page may get shared
  return json({ status: state, items: nums.map((n) => ({ code: codeFor(n), name: results.find((p) => p.num === n)?.name ?? '' })), amount: order.amount / 100, payUrl })
}

// PhonePe's call is only a nudge: we ask them for the truth before changing anything.
async function webhook(request, env) {
  if (!env.PHONEPE_WEBHOOK_USER || !env.PHONEPE_WEBHOOK_PASSWORD) return fail(503, 'Not set up.')
  const bytes = new TextEncoder().encode(`${env.PHONEPE_WEBHOOK_USER}:${env.PHONEPE_WEBHOOK_PASSWORD}`)
  const want = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('')
  const got = (request.headers.get('authorization') || '').replace(/^SHA256[\s(]*|\)$/gi, '').toLowerCase()
  if (got !== want) return fail(401, 'Not PhonePe.')
  const body = await request.json().catch(() => null)
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(String(body?.payload?.merchantOrderId ?? '')).first()
  // an error here makes PhonePe try again, which is what we want
  if (order) await settle(env, order)
  return json({ ok: true })
}

export async function shopCheckout(request, env, url) {
  if (url.pathname === '/api/checkout' && request.method === 'POST') {
    const origin = request.headers.get('origin')
    if (origin && origin !== url.origin) return fail(403, 'That request came from another site.')
    return start(request, env, url)
  }
  if (url.pathname === '/api/phonepe/webhook' && request.method === 'POST') return webhook(request, env)
  const m = url.pathname.match(/^\/api\/order\/(NNT-[0-9a-f]{32})$/)
  if (m && request.method === 'GET') return status(env, m[1])
  return null
}

export async function adminOrders(request, env, path) {
  const db = env.DB
  if (path === 'orders' && request.method === 'GET') {
    // catch payments whose buyer never came back to us
    if (configured(env)) {
      const { results } = await db.prepare("SELECT * FROM orders WHERE status = 'pending' ORDER BY created DESC LIMIT 20").all()
      await Promise.allSettled(results.map((o) => settle(env, o)))
    }
    // buyers who didn't pay: their details aren't needed for long
    await db.prepare("DELETE FROM orders WHERE status = 'failed' AND created < ?").bind(Date.now() - 7 * 86400000).run()
    const { results } = await db.prepare(`SELECT id, pieces, amount, name, phone, address, pincode, status, created, shipped_at, txn
      FROM orders WHERE status != 'failed' ORDER BY created DESC LIMIT 200`).all()
    const names = new Map((await db.prepare('SELECT num, name FROM pieces').all()).results.map((p) => [p.num, p.name]))
    return json(results.map((o) => ({ ...o, pieces: undefined, items: JSON.parse(o.pieces).map((n) => ({ code: codeFor(n), name: names.get(n) ?? '' })), amount: o.amount / 100 })))
  }
  const m = path.match(/^orders\/(NNT-[0-9a-f]{32})\/shipped$/)
  if (m && request.method === 'POST') {
    const done = await db.prepare("UPDATE orders SET shipped_at = ? WHERE id = ? AND status = 'paid'").bind(Date.now(), m[1]).run()
    return done.meta.changes ? json({ ok: true }) : fail(409, 'Only a paid order can be marked shipped.')
  }
  return null
}
