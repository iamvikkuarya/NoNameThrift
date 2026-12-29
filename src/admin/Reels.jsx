import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import { Button, Problem, Screen } from './ui.jsx'
import { Sortable } from './Sortable.jsx'
import { BAD_POST, readPost } from '../../worker/instagram.js'
import { isHevc, withoutDetails } from './video.js'

const input = 'mt-1 block w-full rounded-lg border border-neutral-300 px-3 text-base'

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
      // the place it was filmed stays on the phone
      const video = await withoutDetails(file)
      const poster = await firstFrame(video)
      // a login that has run out is found now, not after the whole video has been sent
      await api.reels()
      const { id } = await api.addReel(post, video, setProgress)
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
    setError('')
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
      {reels?.length > 1 && <p className="text-xs text-neutral-500 lg:text-sm">Drag ⠿ to set the order. Number 1 shows first. A new reel goes to the front.</p>}
      {reels?.length > 0 && (
        <Sortable section="reels" list={reels.map((r) => ({ ...r, code: r.id }))} reload={load} onError={setError}
          onSave={api.orderReels} name={(r) => `reel ${r.link}`} render={(r) => (
            <div className="flex items-center gap-3 p-2">
              <a href={r.video} target="_blank" rel="noopener noreferrer" aria-label="Watch this video" className="h-20 w-12 flex-none overflow-hidden rounded-lg bg-neutral-100">
                {r.poster && <img src={r.poster} alt="" className="h-full w-full object-cover" />}
              </a>
              <div className="flex min-w-0 flex-1 flex-col items-start">
                <a href={r.link} target="_blank" rel="noopener noreferrer" className="flex min-h-11 max-w-full items-center text-sm underline">Instagram post</a>
                <button type="button" onClick={() => remove(r)} className="h-11 rounded-lg border border-neutral-300 px-3 text-sm">Remove</button>
              </div>
            </div>
          )} />
      )}
    </Screen>
  )
}
