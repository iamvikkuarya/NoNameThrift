import { useEffect, useRef, useState } from 'react'

// Instagram's own embed of one post, as a plain frame: none of their script runs on this site.
// Only the photos show: the frame is pushed up past its header and cut off under the picture.
// These are the embed's own sizes, so check them if Instagram changes its look.
const HEADER = 54
const REST = 207 // the header and everything under the picture
export function InstagramPost({ url, name }) {
  const frame = useRef(null)
  const [height, setHeight] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [silent, setSilent] = useState(false)
  // a post that was removed or made private never says how tall it is
  useEffect(() => {
    if (!loaded) return
    const timer = setTimeout(() => setSilent(true), 8000)
    return () => clearTimeout(timer)
  }, [loaded])
  // the frame says how tall its post is
  useEffect(() => {
    const on = (e) => {
      if (e.origin !== 'https://www.instagram.com' || e.source !== frame.current?.contentWindow) return
      try {
        const m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data
        if (m?.type === 'MEASURE' && m.details?.height) setHeight(m.details.height)
      } catch {
        // some other message
      }
    }
    addEventListener('message', on)
    return () => removeEventListener('message', on)
  }, [])
  // or it says it is too short to hold a picture: the widest one is about half as tall as wide
  const broken = height ? height - REST < (frame.current?.clientWidth ?? 0) / 2 : silent
  return (
    <div>
      {/* square until the frame has said how tall the picture is */}
      {/* clip, not hidden: a hidden box can still be scrolled by focus, which would slide the header back in */}
      <div className={`relative w-full overflow-clip bg-white ${broken ? 'invisible h-0' : height ? '' : 'aspect-square'}`} style={{ height: height && !broken ? height - REST : undefined }}>
        <iframe
          ref={frame}
          src={`${url}embed/`}
          title={`${name} on Instagram`}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          scrolling="no"
          className="absolute left-0 w-full border-0"
          style={{ top: -HEADER, height: height || `calc(100% + ${REST}px)` }}
        />
      </div>
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm underline outline-none focus-visible:ring-2 focus-visible:ring-ink">
        See it on Instagram
      </a>
    </div>
  )
}
