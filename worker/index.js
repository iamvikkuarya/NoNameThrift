// API for the shop and for /admin.html. Jacket details live in D1, photos in R2:
// PHOTOS is what customers see, PRIVATE holds raw uploads and unfinished cutouts.
import { accessAllows } from './access.js'
import { ORDERS_TABLE, adminOrders, settle, shopCheckout } from './checkout.js'
import { configured } from './phonepe.js'
import { BAD_PRICE, readPrice } from './price.js'
import { BAD_POST, readPost } from './instagram.js'
import { REELS_TABLE, adminReels, publicReels, reelFile } from './reels.js'

const SLOTS = ['front', 'back', 'side', 'closeup']
const TEXT = ['name', 'size', 'condition', 'about', 'fabric', 'chest', 'length', 'fit', 'flaws']
const RAIL_MAX = 8
// anything new to The Rest goes to the front of it
const FIRST_IN_REST = 'rest_position = (SELECT COALESCE(MIN(rest_position), 1) - 1 FROM pieces)'

const NO_STORAGE = "Photo storage isn't switched on yet."
const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, error) => json({ error }, status)
const codeFor = (n) => `NN-${String(n).padStart(3, '0')}`

let ready
function init(db) {
  ready ??= (async () => {
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS pieces (
        num INTEGER PRIMARY KEY AUTOINCREMENT,
        status TEXT NOT NULL DEFAULT 'draft',
        rail_position INTEGER,
        price INTEGER,
        name TEXT, size TEXT, condition TEXT, about TEXT, fabric TEXT, chest TEXT, length TEXT, fit TEXT, flaws TEXT,
        front TEXT, back TEXT, side TEXT, closeup TEXT)`),
      db.prepare(ORDERS_TABLE),
      db.prepare(REELS_TABLE),
    ])
    // where the jacket is meant to go: 1 = rail (needs a side photo), 0 = the rest
    const cols = await db.prepare('PRAGMA table_info(pieces)').all()
    const orderCols = await db.prepare('PRAGMA table_info(orders)').all()
    const reelCols = await db.prepare('PRAGMA table_info(reels)').all()
    const add = async (name, type, table = 'pieces') => {
      if ({ pieces: cols, orders: orderCols, reels: reelCols }[table].results.some((c) => c.name === name)) return
      // right after a deploy, another copy of the server may add it first
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`).run().catch((e) => {
        if (!/duplicate column/i.test(e.message)) throw e
      })
    }
    await add('for_rail', 'INTEGER NOT NULL DEFAULT 0')
    // place in The Rest, lowest first
    await add('rest_position', 'INTEGER')
    // set while someone is paying for it
    await add('held_until', 'INTEGER')
    await add('held_by', 'TEXT')
    await add('url', 'TEXT', 'orders')
    await add('token', 'TEXT', 'orders')
    await add('instagram', 'TEXT')
    // place in the reel row, lowest first; none yet means it is new and goes to the front
    await add('position', 'INTEGER', 'reels')
  })().catch((e) => {
    ready = null
    throw e
  })
  return ready
}

const shape = (r) => ({ ...r, num: undefined, held_by: undefined, code: codeFor(r.num) })
// the sample jackets' photos were redone under the same names, and browsers keep them for a week
const fresh = (p) => (p?.startsWith('pieces/') ? `${p}?v=2` : p)

const forShop = (r) => ({
  code: codeFor(r.num),
  name: r.name || 'Untitled',
  price: r.price || 0,
  size: r.size || '',
  condition: r.condition || null,
  about: r.about || null,
  fabric: r.fabric || null,
  fits: [r.chest && `Chest ${r.chest} in`, r.length && `length ${r.length} in`, r.fit].filter(Boolean).join(' · ') || null,
  flaws: r.flaws || null,
  front: fresh(r.front), back: fresh(r.back), side: r.side, closeup: r.closeup,
  instagram: r.instagram || null,
  hero: r.rail_position != null,
  sold: r.status === 'sold',
  held: r.status === 'live' && r.held_until > Date.now(),
})

async function authed(request, env) {
  if (env.TEAM_DOMAIN && env.POLICY_AUD) return accessAllows(request, env)
  if (!env.ADMIN_KEY) return false
  const hash = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  const [a, b] = await Promise.all([hash(request.headers.get('x-admin-key') || ''), hash(env.ADMIN_KEY)])
  return crypto.subtle.timingSafeEqual(a, b)
}

const get = (db, num) => db.prepare('SELECT * FROM pieces WHERE num = ?').bind(num).first()

async function webp(env, body) {
  const out = await env.IMAGES.input(body).output({ format: 'image/webp', quality: 80 })
  return new Response(out.image()).arrayBuffer()
}

async function setRail(db, row, on, replace) {
  if (!on) return db.prepare(`UPDATE pieces SET rail_position = NULL, for_rail = 0${row.rail_position != null ? `, ${FIRST_IN_REST}` : ''} WHERE num = ?`).bind(row.num).run()
  if (row.rail_position != null) return
  if (!row.side) throw new UserError('Add a side photo first. Jackets on the rail hang side-on.')
  // the check and the change are one statement each, so two admins can't both get the last spot
  if (replace) {
    const out = await db.prepare("SELECT num, rail_position FROM pieces WHERE num = ? AND status IN ('live', 'sold') AND rail_position IS NOT NULL").bind(Number(String(replace).slice(3))).first()
    const gone = () => new UserError('That jacket is no longer on the rail.')
    if (!out) throw gone()
    const [took] = await db.batch([
      db.prepare('UPDATE pieces SET rail_position = ? WHERE num = ? AND EXISTS (SELECT 1 FROM pieces WHERE num = ? AND rail_position = ?)').bind(out.rail_position, row.num, out.num, out.rail_position),
      db.prepare(`UPDATE pieces SET rail_position = NULL, ${FIRST_IN_REST} WHERE num = ? AND EXISTS (SELECT 1 FROM pieces WHERE num = ? AND rail_position = ?)`).bind(out.num, row.num, out.rail_position),
    ])
    if (!took.meta.changes) throw gone()
    return
  }
  const took = await db.prepare(`UPDATE pieces SET rail_position = (SELECT COALESCE(MAX(rail_position), -1) + 1 FROM pieces)
    WHERE num = ? AND (SELECT COUNT(*) FROM pieces WHERE rail_position IS NOT NULL) < ${RAIL_MAX}`).bind(row.num).run()
  if (!took.meta.changes) throw new UserError(`The rail is full (${RAIL_MAX}). Pick a jacket to replace.`)
}

class UserError extends Error {}

function missing(row, rail = false) {
  const m = []
  if (!row.name?.trim()) m.push('name')
  if (!row.price) m.push('price')
  if (!row.size) m.push('size')
  if (!row.front) m.push('front photo')
  if (!row.back) m.push('back photo')
  if (rail && !row.side) m.push('side photo')
  return m
}

const PAYING = 'Someone is paying for it right now. Try again in a few minutes.'

// Before an admin takes a live piece off sale: a payment we never heard back about may have gone
// through, so ask. Returns the refusal, or nothing when it is safe to carry on.
async function checkPayment(env, row) {
  if (row.status !== 'live' || !row.held_by || !configured(env)) return
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(row.held_by).first()
  if (!order?.url) return
  let state
  try {
    state = await settle(env, order)
  } catch (e) {
    console.error(e.message)
    // PhonePe doesn't know the order, so nothing was paid. Any other failure leaves it unknown
    if (e.status !== 404) {
      // PhonePe being busy or unreachable passes; a rejected key or a wrong amount doesn't
      const passing = e.status >= 500 || e.status === 429 || ['TypeError', 'TimeoutError', 'AbortError'].includes(e.name)
      return fail(502, passing ? "Couldn't check its payment just now. Try again in a minute." : "Couldn't check its payment. Look up the order in the PhonePe dashboard.")
    }
  }
  if (state === 'paid') return fail(409, 'It has just been paid for. Check Orders.')
}

async function admin(request, env, path) {
  const db = env.DB
  const method = request.method
  const orders = await adminOrders(request, env, path)
  if (orders) return orders
  const reels = await adminReels(request, env, path)
  if (reels) return reels
  if (path === 'pieces' && method === 'GET') {
    const { results } = await db.prepare('SELECT * FROM pieces ORDER BY num DESC').all()
    return json(results.map(shape))
  }
  if (path === 'pieces' && method === 'POST') {
    const row = await db.prepare("INSERT INTO pieces (status) VALUES ('draft') RETURNING *").first()
    return json(shape(row))
  }
  if (path === 'order' && method === 'POST') {
    const { section, codes } = await request.json()
    const column = { rail: 'rail_position', rest: 'rest_position' }[section]
    if (!column || !Array.isArray(codes)) return fail(400, 'Unknown order.')
    const { results } = await db.prepare(`SELECT num FROM pieces WHERE status IN ('live', 'sold') AND rail_position IS ${section === 'rail' ? 'NOT NULL' : 'NULL'}`).all()
    const now = new Set(results.map((r) => codeFor(r.num)))
    if (codes.length !== now.size || new Set(codes).size !== codes.length || !codes.every((c) => now.has(c))) return fail(409, 'The list has changed. Reload and try again.')
    if (codes.length) await db.batch(codes.map((c, i) => db.prepare(`UPDATE pieces SET ${column} = ? WHERE num = ?`).bind(i, Number(c.slice(3)))))
    return json({ ok: true })
  }
  const m = path.match(/^pieces\/NN-(\d+)(?:\/(.+))?$/)
  if (!m) return fail(404, 'Not found')
  const num = Number(m[1])
  const code = codeFor(num)
  const rest = m[2]
  const row = await get(db, num)
  if (!row) return fail(404, 'That jacket no longer exists.')

  if (!rest && method === 'PATCH') {
    const body = await request.json()
    const set = {}
    for (const k of TEXT) if (k in body) set[k] = String(body[k] ?? '').slice(0, 2000)
    if ('instagram' in body) {
      set.instagram = readPost(body.instagram)
      if (set.instagram === undefined) return fail(400, BAD_POST)
    }
    if ('for_rail' in body) set.for_rail = body.for_rail ? 1 : 0
    if ('price' in body) {
      set.price = readPrice(body.price)
      if (set.price === undefined) return fail(400, BAD_PRICE)
    }
    if (row.status !== 'draft' && !(keys => keys.length === 1 && keys[0] === 'for_rail')(Object.keys(set))) {
      // it is on the site: it can't lose the things a customer needs
      const gaps = missing({ ...row, ...set }).filter((g) => !g.includes('photo'))
      if (gaps.length) return fail(400, `This jacket is on the site, so it needs a ${gaps.join(', ')}.`)
    }
    const keys = Object.keys(set)
    if (keys.length) await db.prepare(`UPDATE pieces SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE num = ?`).bind(...keys.map((k) => set[k]), num).run()
    return json(shape(await get(db, num)))
  }
  if (!rest && method === 'DELETE') {
    if (row.status !== 'draft') return fail(400, 'Only drafts can be deleted. Mark it sold instead.')
    for (const bucket of [env.PHOTOS, env.PRIVATE].filter(Boolean)) {
      const { objects } = await bucket.list({ prefix: `${code}/` })
      if (objects.length) await bucket.delete(objects.map((o) => o.key))
    }
    await db.prepare('DELETE FROM pieces WHERE num = ?').bind(num).run()
    return json({ ok: true })
  }
  if (rest === 'status' && method === 'POST') {
    const { status, rail, replace } = await request.json()
    if (![undefined, 'live', 'sold', 'removed'].includes(status)) return fail(400, 'Unknown status.')
    if (status === 'live') {
      const gaps = missing(row, rail || row.rail_position != null)
      if (gaps.length) return fail(400, `Still missing: ${gaps.join(', ')}.`)
    }
    if (status === 'sold') {
      // stays on the site (and on its rail spot) with a Sold mark, until it is removed
      if (row.status !== 'live') return fail(400, 'Only a live jacket can be marked sold.')
      const unpaid = await checkPayment(env, row)
      if (unpaid) return unpaid
      const marked = await db.prepare(`UPDATE pieces SET status = 'sold', held_by = NULL, held_until = NULL
        WHERE num = ? AND status = 'live' AND (held_until IS NULL OR held_until <= ?)`).bind(num, Date.now()).run()
      if (!marked.meta.changes) return fail(400, PAYING)
    } else if (status === 'removed') {
      if (row.status !== 'sold' && row.status !== 'live') return fail(400, 'Only a live or sold jacket can be removed.')
      const unpaid = await checkPayment(env, row)
      if (unpaid) return unpaid
      // pulling it mid-payment would leave a buyer paying for a piece that is gone. Checked in the
      // same statement as the change, so a payment can't start in between
      const gone = await db.prepare(`UPDATE pieces SET status = 'removed', rail_position = NULL, for_rail = 0, held_by = NULL, held_until = NULL
        WHERE num = ? AND (status = 'sold' OR (status = 'live' AND (held_until IS NULL OR held_until <= ?)))`).bind(num, Date.now()).run()
      if (!gone.meta.changes) return fail(400, PAYING)
    } else {
      if (rail && status !== 'live' && row.status !== 'live') return fail(400, 'Only a live jacket can go on the rail.')
      if (rail !== undefined) await setRail(db, row, rail, replace)
      const arriving = row.status === 'draft' || row.status === 'removed'
      if (status === 'live') await db.prepare(`UPDATE pieces SET status = 'live'${arriving ? `, ${FIRST_IN_REST}` : ''}${row.status !== 'live' ? ', held_by = NULL, held_until = NULL' : ''} WHERE num = ?`).bind(num).run()
    }
    return json(shape(await get(db, num)))
  }

  const p = rest?.match(/^photos\/(\w+)(?:\/(orig|cut|final))?$/)
  if (!p || !SLOTS.includes(p[1])) return fail(404, 'Not found')
  const [, slot, kind] = p
  if (!env.PHOTOS || !env.PRIVATE || !env.IMAGES) return fail(503, NO_STORAGE)
  const key = (k) => `${code}/${slot}-${k}`
  const publish = async (bytes) => {
    const name = `${code}/${slot}-${Date.now()}.webp`
    await env.PHOTOS.put(name, bytes, { httpMetadata: { contentType: 'image/webp' } })
    await db.prepare(`UPDATE pieces SET ${slot} = ? WHERE num = ?`).bind(`media/${name}`, num).run()
    if (row[slot]?.startsWith(`media/${code}/`)) await env.PHOTOS.delete(row[slot].slice(6))
    return json(shape(await get(db, num)))
  }

  if (!kind && method === 'POST') {
    const bytes = await request.arrayBuffer()
    if (!bytes.byteLength || bytes.byteLength > 15e6) return fail(400, 'That photo is empty or too large.')
    const keep = () => env.PRIVATE.put(key('orig'), bytes, { httpMetadata: { contentType: 'image/jpeg' } })
    if (slot === 'closeup') {
      await keep()
      return publish(await webp(env, new Blob([bytes]).stream()))
    }
    let cut
    try {
      const out = await env.IMAGES.input(new Blob([bytes]).stream()).transform({ segment: 'foreground' }).output({ format: 'image/png' })
      cut = await new Response(out.image()).arrayBuffer()
    } catch (e) {
      console.error(e)
      return fail(502, 'Background removal failed. Check your internet and try again.')
    }
    // only now: a failed replacement must not leave the old cutout with the new photo
    await keep()
    await env.PRIVATE.put(key('cut'), cut, { httpMetadata: { contentType: 'image/png' } })
    return json({ ok: true })
  }
  if ((kind === 'orig' || kind === 'cut') && method === 'GET') {
    const obj = await env.PRIVATE.get(key(kind))
    if (!obj) return fail(404, 'No photo yet.')
    return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'application/octet-stream', 'cache-control': 'no-store' } })
  }
  if (kind === 'cut' && method === 'PUT') {
    await env.PRIVATE.put(key('cut'), await request.arrayBuffer(), { httpMetadata: { contentType: 'image/png' } })
    return json({ ok: true })
  }
  if (kind === 'cut' && method === 'DELETE') {
    await env.PRIVATE.delete(key('cut'))
    return json({ ok: true })
  }
  if (kind === 'final' && method === 'PUT' && slot !== 'closeup') {
    const res = await publish(await webp(env, new Blob([await request.arrayBuffer()]).stream()))
    // aligned and saved: drop the working cutout, so replacing another photo later doesn't re-align this one
    await env.PRIVATE.delete(key('cut'))
    return res
  }
  return fail(405, 'Not allowed')
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/media/')) {
      if (!env.PHOTOS) return new Response(NO_STORAGE, { status: 503 })
      let name
      try {
        name = decodeURIComponent(url.pathname.slice(7))
      } catch {
        return new Response('Not found', { status: 404 })
      }
      if (name.startsWith('reels/')) return reelFile(request, env.PHOTOS, name)
      const obj = await env.PHOTOS.get(name)
      if (!obj) return new Response('Not found', { status: 404 })
      return new Response(obj.body, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' } })
    }
    try {
      await init(env.DB)
      if (url.pathname === '/api/pieces' && request.method === 'GET') {
        let preview = -1
        const want = url.searchParams.get('preview')?.match(/^NN-(\d+)$/)
        if (want && (await authed(request, env))) preview = Number(want[1])
        const { results } = await env.DB.prepare("SELECT * FROM pieces WHERE (status IN ('live', 'sold') OR num = ?) AND front IS NOT NULL ORDER BY rail_position IS NULL, rail_position, rest_position IS NULL, rest_position, num").bind(preview).all()
        return json(results.map((r) => ({ ...forShop(r), pay: configured(env) })))
      }
      if (url.pathname === '/api/reels' && request.method === 'GET') return json(await publicReels(env.DB))
      if (url.pathname.startsWith('/api/admin/')) {
        if (!(await authed(request, env))) return fail(401, 'Wrong admin key.')
        // the login cookie goes along with requests other sites make, so changes must come from ours
        const origin = request.headers.get('origin')
        if (request.method !== 'GET' && origin && origin !== url.origin) return fail(403, 'That request came from another site.')
        return await admin(request, env, url.pathname.slice(11))
      }
      return (await shopCheckout(request, env, url)) ?? fail(404, 'Not found')
    } catch (e) {
      if (e instanceof UserError) return fail(409, e.message)
      console.error(e)
      return fail(500, 'Something broke on the server.')
    }
  },
}
