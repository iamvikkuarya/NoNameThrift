// Videos of the shop's pieces being worn, uploaded from the admin. Each one links to its
// Instagram post. The files live in R2 next to the photos, under reels/.
import { BAD_POST, readPost } from './instagram.js'

export const REELS_TABLE = 'CREATE TABLE IF NOT EXISTS reels (id TEXT PRIMARY KEY, posted TEXT NOT NULL, permalink TEXT NOT NULL, video TEXT, poster TEXT)'

// Cloudflare refuses a request over 100 MB before it gets here
const MAX_VIDEO = 95e6
const MAX_POSTER = 2e6

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
const fail = (status, error) => json({ error }, status)

export async function publicReels(db) {
  const { results } = await db.prepare('SELECT * FROM reels WHERE video IS NOT NULL ORDER BY position IS NOT NULL, position, posted DESC').all()
  return results.map((r) => ({ id: r.id, link: r.permalink, video: `/media/${r.video}`, poster: r.poster && `/media/${r.poster}` }))
}

// /api/admin/reels…  The caller has already checked who is asking. Nothing for other paths.
export async function adminReels(request, env, path) {
  const m = path.match(/^reels(?:\/([\w-]+)(\/poster)?)?$/)
  if (!m) return
  const [, id, poster] = m
  const { method } = request
  const db = env.DB
  if (!id && method === 'GET') return json(await publicReels(db))
  if (!env.PHOTOS) return fail(503, "Photo storage isn't switched on yet.")
  const size = Number(request.headers.get('content-length'))

  if (id === 'order' && !poster && method === 'POST') {
    const { ids } = await request.json()
    const now = new Set((await publicReels(db)).map((r) => r.id))
    if (!Array.isArray(ids) || ids.length !== now.size || new Set(ids).size !== ids.length || !ids.every((i) => now.has(i))) return fail(409, 'The list has changed. Reload and try again.')
    if (ids.length) await db.batch(ids.map((reel, i) => db.prepare('UPDATE reels SET position = ? WHERE id = ?').bind(i, reel)))
    return json({ ok: true })
  }

  if (!id && method === 'POST') {
    const link = readPost(new URL(request.url).searchParams.get('link'))
    if (!link) return fail(400, BAD_POST)
    // the same post may be written /p/ or /reel/, so go by its code
    const there = await db.prepare('SELECT 1 FROM reels WHERE instr(permalink, ?) > 0').bind(`/${link.split('/').at(-2)}/`).first()
    if (there) return fail(409, 'That post is already on the site.')
    // phones hand over .mp4 or .mov; both are sent out as mp4, which browsers will try
    if (!/^video\/(mp4|quicktime)$/.test(request.headers.get('content-type'))) return fail(400, 'Choose an MP4 or MOV video.')
    if (!size || size > MAX_VIDEO) return fail(400, 'The video must be under 95 MB.')
    const reel = crypto.randomUUID()
    const video = `reels/${reel}.mp4`
    await env.PHOTOS.put(video, request.body, { httpMetadata: { contentType: 'video/mp4' } })
    await db.prepare('INSERT INTO reels (id, posted, permalink, video) VALUES (?, ?, ?, ?)').bind(reel, new Date().toISOString(), link, video).run()
    return json({ id: reel })
  }
  const row = id && (await db.prepare('SELECT * FROM reels WHERE id = ?').bind(id).first())
  if (!row) return fail(404, 'That reel no longer exists.')
  if (poster && method === 'PUT') {
    if (!size || size > MAX_POSTER) return fail(400, 'That picture is empty or too large.')
    const name = `reels/${id}.jpg`
    await env.PHOTOS.put(name, request.body, { httpMetadata: { contentType: 'image/jpeg' } })
    await db.prepare('UPDATE reels SET poster = ? WHERE id = ?').bind(name, id).run()
    return json({ ok: true })
  }
  if (!poster && method === 'DELETE') {
    await db.prepare('DELETE FROM reels WHERE id = ?').bind(id).run()
    const files = [row.video, row.poster].filter(Boolean)
    if (files.length) await env.PHOTOS.delete(files)
    return json({ ok: true })
  }
  return fail(405, 'Not allowed')
}

// Video has to be sent in pieces when asked for: iPhones won't play it otherwise.
export async function reelFile(request, bucket, name) {
  const head = await bucket.head(name)
  if (!head) return new Response('Not found', { status: 404 })
  const size = head.size
  const headers = { 'content-type': head.httpMetadata?.contentType || 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=86400' }
  const m = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/)
  if (!m || (!m[1] && !m[2])) return new Response((await bucket.get(name)).body, { headers: { ...headers, 'content-length': String(size) } })
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
  const part = await bucket.get(name, { range: { offset: start, length: end - start + 1 } })
  return new Response(part.body, { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) } })
}
