import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Button, Problem, Screen } from './ui.jsx'
import { BAD_POST, readPost } from '../../worker/instagram.js'

const input = 'mt-1 block w-full rounded-lg border border-neutral-300 px-3 text-base'

// iPhones record HEVC ("High Efficiency") by default, which many phones and computers can't play.
// Its name is in the file's index, the box called moov.
async function isHevc(file) {
  for (let at = 0; at + 16 <= file.size; ) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer())
    let size = head.getUint32(0)
    const type = String.fromCharCode(...new Uint8Array(head.buffer, 4, 4))
    if (size === 1) size = Number(head.getBigUint64(8))
    else if (size === 0) size = file.size - at
    if (size < 8) return false
    if (type === 'moov') return /hvc1|hev1|dvh1|dvhe/.test(new TextDecoder('latin1').decode(await file.slice(at, at + size).arrayBuffer()))
    at += size
  }
  return false
}

// The first frame of the video, shown while it loads. Null if this browser won't give one up:
// iPhones don't always, and the reel plays all the same.
function firstFrame(file) {
  return new Promise((ok) => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    const done = (blob = null) => {
      clearTimeout(timer)
      URL.revokeObjectURL(url)
      ok(blob)
    }
    const timer = setTimeout(done, 10000)
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.onerror = () => done()
    // not loadeddata: an iPhone may never load that for a video that isn't playing
    v.onloadedmetadata = () => {
      v.currentTime = Math.min(0.1, v.duration || 0)
    }
    v.onseeked = () => {
      if (!v.videoWidth) return done()
      const s = Math.min(1, 720 / v.videoWidth)
      const c = document.createElement('canvas')
      c.width = Math.round(v.videoWidth * s)
      c.height = Math.round(v.videoHeight * s)
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
      c.toBlob(done, 'image/jpeg', 0.85)
    }
    v.src = url
    v.load()
  })
}

export function Reels() {
  const [reels, setReels] = useState(null)
  const [link, setLink] = useState('')
  const [file, setFile] = useState(null)
  const [progress, setProgress] = useState(null) // 0-100 while uploading
  const [error, setError] = useState('')
  const picker = useRef(null)
  const post = readPost(link)

  const load = useCallback(async () => {
    try {
      setReels(await api.reels())
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const add = async (e) => {
    e.preventDefault()
    setError('')
    setProgress(0)
    try {
      if (await isHevc(file)) throw new Error('This video is in HEVC, which many phones can\'t play. On the iPhone, set Settings, Camera, Formats to Most Compatible and record again, or export it as H.264.')
      const poster = await firstFrame(file)
      // a login that has run out is found now, not after the whole video has been sent
      await api.reels()
      const { id } = await api.addReel(post, file, setProgress)
      // the video is on the site by now, so a lost picture is not a failed upload
      if (poster) await api.reelPoster(id, poster).catch(() => {})
      setLink('')
      setFile(null)
      picker.current.value = ''
    } catch (e) {
      setError(e.message)
    }
    await load()
    setProgress(null)
  }

  const remove = async (r) => {
    if (!confirm('Remove this reel from the site? It stays on Instagram.')) return
    try {
      await api.removeReel(r.id)
    } catch (e) {
      setError(e.message)
    }
    await load()
  }

  const busy = progress !== null
  return (
    <Screen title="Reels" back="#/" width="md">
      <form onSubmit={add} className="flex flex-col gap-3">
        <label className="text-sm">
          Video
          <input ref={picker} type="file" accept="video/mp4,video/quicktime" disabled={busy} onChange={(e) => setFile(e.target.files[0] ?? null)} className={`${input} py-3`} />
        </label>
        <label className="text-sm">
          Its Instagram link
          <input type="url" inputMode="url" value={link} disabled={busy} onChange={(e) => setLink(e.target.value)} placeholder="https://www.instagram.com/reel/…" aria-invalid={post === undefined} className={`${input} h-12`} />
          {post === undefined && <span className="mt-1 block text-xs text-red-700">{BAD_POST}</span>}
        </label>
        <Problem>{error}</Problem>
        <Button type="submit" disabled={busy || !file || !post}>{busy ? `Uploading ${progress}%` : 'Add to site'}</Button>
      </form>
      {reels?.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">No reels on the site yet.</p>}
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {reels?.map((r) => (
          <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-2">
            <video src={r.video} poster={r.poster ?? undefined} controls playsInline preload="none" className="aspect-[9/16] w-full rounded-lg bg-neutral-100 object-cover" />
            <a href={r.link} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center text-sm underline">Instagram post</a>
            <Button quiet onClick={() => remove(r)}>Remove</Button>
          </li>
        ))}
      </ul>
    </Screen>
  )
}
