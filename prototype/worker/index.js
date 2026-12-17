// API for the shop and for /admin.html. Jacket details live in D1, photos in R2:
// PHOTOS is what customers see, PRIVATE holds raw uploads and unfinished cutouts.
import { accessAllows } from './access.js'

const SLOTS = ['front', 'back', 'side', 'closeup']
const TEXT = ['name', 'size', 'condition', 'about', 'fabric', 'chest', 'length', 'fit', 'flaws']
const RAIL_MAX = 8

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
    ])
    // where the jacket is meant to go: 1 = rail (needs a side photo), 0 = the rest
    const cols = await db.prepare('PRAGMA table_info(pieces)').all()
    if (!cols.results.some((c) => c.name === 'for_rail')) await db.prepare('ALTER TABLE pieces ADD COLUMN for_rail INTEGER NOT NULL DEFAULT 0').run()

  })().catch((e) => {
    ready = null
    throw e
  })
  return ready
}

const shape = (r) => ({ ...r, num: undefined, code: codeFor(r.num) })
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
  front: r.front, back: r.back, side: r.side, closeup: r.closeup,
  hero: r.rail_position != null,
  sold: r.status === 'sold',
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
  if (!on) return db.prepare('UPDATE pieces SET rail_position = NULL, for_rail = 0 WHERE num = ?').bind(row.num).run()
  if (row.rail_position != null) return
  if (!row.side) throw new UserError('Add a side photo first. Jackets on the rail hang side-on.')
  const { results } = await db.prepare("SELECT num, rail_position FROM pieces WHERE status IN ('live', 'sold') AND rail_position IS NOT NULL").all()
  if (replace) {
    const out = results.find((r) => codeFor(r.num) === replace)
    if (!out) throw new UserError('That jacket is no longer on the rail.')
    return db.batch([
      db.prepare('UPDATE pieces SET rail_position = NULL WHERE num = ?').bind(out.num),
      db.prepare('UPDATE pieces SET rail_position = ? WHERE num = ?').bind(out.rail_position, row.num),
    ])
  }
  if (results.length >= RAIL_MAX) throw new UserError(`The rail is full (${RAIL_MAX}). Pick a jacket to replace.`)
  const next = Math.max(-1, ...results.map((r) => r.rail_position)) + 1
  return db.prepare('UPDATE pieces SET rail_position = ? WHERE num = ?').bind(next, row.num).run()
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

async function admin(request, env, path) {
  const db = env.DB
  const method = request.method
  if (path === 'pieces' && method === 'GET') {
    const { results } = await db.prepare('SELECT * FROM pieces ORDER BY num DESC').all()
    return json(results.map(shape))
  }
  if (path === 'pieces' && method === 'POST') {
    const row = await db.prepare("INSERT INTO pieces (status) VALUES ('draft') RETURNING *").first()
    return json(shape(row))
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
    if ('for_rail' in body) set.for_rail = body.for_rail ? 1 : 0
    // first number in the field, so "Rs. 1,699" and "₹1699/-" both read as 1699
    if ('price' in body) set.price = Math.round(Number(String(body.price ?? '').replace(/,/g, '').match(/\d+(\.\d+)?/)?.[0] || 0)) || null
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
      await db.prepare("UPDATE pieces SET status = 'sold' WHERE num = ?").bind(num).run()
    } else if (status === 'removed') {
      if (row.status !== 'sold') return fail(400, 'Mark it sold first.')
      await db.prepare("UPDATE pieces SET status = 'removed', rail_position = NULL, for_rail = 0 WHERE num = ?").bind(num).run()
    } else {
      if (rail && status !== 'live' && row.status !== 'live') return fail(400, 'Only a live jacket can go on the rail.')
      if (rail !== undefined) await setRail(db, row, rail, replace)
      if (status === 'live') await db.prepare("UPDATE pieces SET status = 'live' WHERE num = ?").bind(num).run()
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
    await env.PRIVATE.put(key('orig'), bytes, { httpMetadata: { contentType: 'image/jpeg' } })
    if (slot === 'closeup') return publish(await webp(env, new Blob([bytes]).stream()))
    let cut
    try {
      const out = await env.IMAGES.input(new Blob([bytes]).stream()).transform({ segment: 'foreground' }).output({ format: 'image/png' })
      cut = await new Response(out.image()).arrayBuffer()
    } catch (e) {
      console.error(e)
      return fail(502, 'Background removal failed. Check your internet and try again.')
    }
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
      const obj = await env.PHOTOS.get(decodeURIComponent(url.pathname.slice(7)))
      if (!obj) return new Response('Not found', { status: 404 })
      return new Response(obj.body, { headers: { 'content-type': 'image/webp', 'cache-control': 'public, max-age=31536000, immutable' } })
    }
    try {
      await init(env.DB)
      if (url.pathname === '/api/pieces' && request.method === 'GET') {
        let preview = -1
        const want = url.searchParams.get('preview')?.match(/^NN-(\d+)$/)
        if (want && (await authed(request, env))) preview = Number(want[1])
        const { results } = await env.DB.prepare("SELECT * FROM pieces WHERE (status IN ('live', 'sold') OR num = ?) AND front IS NOT NULL ORDER BY rail_position IS NULL, rail_position, num").bind(preview).all()
        return json(results.map(forShop))
      }
      if (url.pathname.startsWith('/api/admin/')) {
        if (!(await authed(request, env))) return fail(401, 'Wrong admin key.')
        return await admin(request, env, url.pathname.slice(11))
      }
      return fail(404, 'Not found')
    } catch (e) {
      if (e instanceof UserError) return fail(409, e.message)
      console.error(e)
      return fail(500, 'Something broke on the server.')
    }
  },
}
