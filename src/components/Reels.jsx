import { useEffect, useRef, useState } from 'react'

// asked for once, alongside the stock. No reels, or no answer, and the section just isn't there
const request = fetch('/api/reels', { signal: AbortSignal.timeout(5000) })
  .then((r) => (r.ok ? r.json() : []))
  .then((list) => (Array.isArray(list) ? list : []))
  .catch(() => [])

// null until the answer is in
export function useReels() {
  const [reels, setReels] = useState(null)
  useEffect(() => {
    request.then(setReels)
  }, [])
  return reels
}

const badge = 'absolute grid place-items-center rounded-full bg-ink/60'

function Icon({ d, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
const PLAY = 'M7 4l13 8-13 8z'
const LOUD = 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'
const QUIET = 'M11 5 6 9H3v6h3l5 4zM16 9l6 6M22 9l-6 6'

// a tap on the video goes to its Instagram post; the corner button is for playing it here with sound
function Reel({ reel, number, stopped, loud, onLoud }) {
  const video = useRef(null)
  const [seen, setSeen] = useState(false)
  const [playing, setPlaying] = useState(false)
  // with reduced motion nothing moves until it is asked to
  const [asked, setAsked] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const watch = new IntersectionObserver((all) => setSeen(all.at(-1).intersectionRatio >= 0.6), { threshold: [0, 0.6] })
    watch.observe(video.current)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const v = video.current
    // a browser may refuse to start it, and then the play button stays up
    if (seen && asked && !stopped) v.play().catch(() => {})
    // one just tapped for sound carries on while it is being scrolled into view
    else if (stopped || !loud) v.pause()
  }, [seen, asked, stopped, loud])
  useEffect(() => {
    video.current.muted = !loud
  }, [loud])
  // sound goes off when it leaves the screen, not just for starting out partly off it
  const wasSeen = useRef(false)
  useEffect(() => {
    const left = wasSeen.current && !seen
    wasSeen.current = seen
    if (loud && (left || stopped)) onLoud(false)
  }, [loud, seen, stopped, onLoud])

  // first tap turns the sound on (and starts it if it isn't going); the next turns it off
  const tap = () => {
    const v = video.current
    setAsked(true)
    // one that is only peeking in is brought into view first
    if (!seen) v.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
    const sound = !playing || !loud
    v.muted = !sound // here, not in the effect: iPhones only allow sound from the tap itself
    if (!playing) v.play().catch(() => {})
    onLoud(sound)
  }
  return (
    <div className="relative aspect-[9/16] w-full overflow-hidden rounded-lg bg-ink text-paper">
      <a href={reel.link} target="_blank" rel="noopener noreferrer" aria-label={`Open reel ${number} on Instagram`} className="block h-full w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-paper">
        <video ref={video} src={reel.video} poster={reel.poster ?? undefined} muted playsInline loop preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} className="h-full w-full object-cover" />
      </a>
      <button type="button" onClick={tap} aria-label={`Reel ${number}: ${playing && loud ? 'turn sound off' : 'play with sound'}`} className={`${badge} bottom-3 right-3 h-11 w-11 outline-none focus-visible:ring-2 focus-visible:ring-paper`}>
        <Icon d={!playing ? PLAY : loud ? LOUD : QUIET} />
      </button>
    </div>
  )
}

// `covered`: a piece is open over the page. The cart is a dialog, which is watched for here.
export function Reels({ reels, covered }) {
  const [loud, setLoud] = useState(null)
  const [dialog, setDialog] = useState(false)
  useEffect(() => {
    const watch = new MutationObserver(() => setDialog(!!document.querySelector('dialog[open]')))
    watch.observe(document.body, { subtree: true, attributeFilter: ['open'] })
    return () => watch.disconnect()
  }, [])
  // one setter per reel that stays the same between renders
  const setters = useRef(new Map())
  const setter = (id) => {
    if (!setters.current.has(id)) setters.current.set(id, (on) => setLoud((now) => (on ? id : now === id ? null : now)))
    return setters.current.get(id)
  }

  if (!reels.length) return null
  return (
    <section aria-labelledby="reels-title" className="px-5 py-14 md:px-10 md:py-20 [&:has(+#the-rest)]:pb-0">
      <h2 id="reels-title" className="font-display text-5xl font-extrabold uppercase leading-[0.88]">
        In the wild<span className="text-red">.</span>
      </h2>
      <ul className="mt-6 flex snap-x snap-mandatory gap-3 overflow-x-auto p-1 [justify-content:safe_center] md:gap-5">
        {reels.map((r, i) => (
          <li key={r.id} className="w-[min(70vw,280px,45svh)] shrink-0 snap-center md:w-[min(220px,32svh)]">
            <Reel reel={r} number={i + 1} stopped={covered || dialog} loud={loud === r.id} onLoud={setter(r.id)} />
          </li>
        ))}
      </ul>
    </section>
  )
}
