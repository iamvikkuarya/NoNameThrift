import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react'
import { ASPECT, Garment, Hook, HOOK_Y } from './Garment.jsx'
import { createSim, PHYS } from '../physics.js'

// Half the width the jacket actually fills inside its cutout canvas, for hit-testing.
const HALF = 0.48
// Resting tilt per hanger, degrees.
const LEAN = [0] // at rest every hanger is plumb; only swings and knocks tilt it
// Under-damped on purpose: the hanger swings a little past centre, then settles.
const SWING = { type: 'spring', stiffness: 150, damping: 12, mass: 0.9 }
const SHIFT = { type: 'spring', stiffness: 210, damping: 24 }
// side <-> front, turning on the hook, with a slight overshoot
const TURN = { type: 'spring', stiffness: 130, damping: 15, mass: 0.9 }
const SHADOW = { filter: 'drop-shadow(0 3px 6px rgb(10 10 10 / .16))' }

// On landing, the jackets are pushed on from the right, one after another, and swing to a stop.
const ENTER = { duration: 1.05, stagger: 0.085, ease: [0.22, 1, 0.36, 1], lag: -26, stop: 46 }

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// The tallest a jacket can be for the rail, its name and price to fit under the header on one screen.
// The height is the one that holds still while a phone's URL bar comes and goes.
function fitHeight(sag, top, forward) {
  const vh = document.documentElement.clientHeight
  let above = 0
  document.querySelectorAll('[data-above-rail]').forEach((el) => (above += el.offsetHeight))
  const gaps = vh <= 640 ? 22 : 44
  const label = vh <= 500 ? 40 : 72
  return (vh - (above || 270) - gaps - label - top - sag - 24) / forward
}

// All of the rail's measurements, in px. The rod is a parabola from `end` to
// `vw - end`: `top` at both brackets, `top + sag` in the middle. `rod` is its thickness.
function measure(n) {
  const vw = document.documentElement.clientWidth
  const vh = window.innerHeight
  // Phone mode (swipe, and the middle jacket faces you) is also for any touch screen: there is
  // nothing to hover with there, so the desktop rail would only ever show jackets side-on.
  const narrow = vw < 640
  const phone = narrow || window.matchMedia('(hover: none)').matches
  const forward = phone ? 1.1 : 1.15
  const top = phone || vh < 640 ? 16 : 26 // phone values never read vh: its URL bar changes it mid-scroll
  // never so small the jackets stop being jackets
  const widest = (sag) => Math.max(100, fitHeight(sag, top, forward) * ASPECT)
  let w, pitch, sag, pad, overflow
  if (phone) {
    // tablets and sideways phones have room for more than 290px, if the height allows it
    sag = Math.round(Math.min(30, vw * 0.075))
    w = Math.round(Math.min(narrow ? Math.min(vw * 0.72, 290) : Math.min(vw * 0.45, 360), widest(sag)))
    pitch = Math.round(w * 0.42)
    pad = (vw - pitch) / 2 // so scrollLeft = i * pitch puts piece i in the middle
    overflow = true
  } else {
    const margin = Math.max(28, vw * 0.05)
    const byWidth = (vw - 2 * margin) / ((n - 1) * 0.42 + 1)
    sag = Math.round(clamp(Math.min(vw * 0.034, vh * 0.055), 18, 55))
    w = Math.round(Math.min(clamp(byWidth, 150, 330), widest(sag)))
    // pieces hang side-on, so they only need about 0.4 of their width each
    const spread = n > 1 ? (vw - 2 * margin - w) / (n - 1) : w
    pitch = Math.round(clamp(spread, w * 0.4, w * 0.48))
    overflow = (n - 1) * pitch + w + 32 > vw
    pad = overflow ? Math.round(w * 0.75 - pitch / 2) : (vw - n * pitch) / 2
  }
  const h = Math.round(w / ASPECT)
  return {
    vw,
    w,
    h,
    pitch,
    sag,
    // phones: the brackets sit off-screen, so a hanger never slides past one in view
    end: phone ? -Math.round(w * 0.75) : 24,
    rod: clamp(w * 0.032, 4.5, 7.5),
    pad,
    phone,
    overflow,
    forward,
    top,
    part: Math.round(phone ? w * 0.22 : Math.max(w * 0.07, w * 0.72 - pitch)),
  }
}

function useSizes(n) {
  const [s, setS] = useState(() => measure(n))
  useEffect(() => {
    // Phones fire resize whenever the URL bar shows or hides; only re-render the
    // rail when a measurement really changes.
    const on = () => {
      const m = measure(n)
      setS((o) => (Object.keys(m).every((k) => o[k] === m[k]) ? o : m))
    }
    on()
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [n])
  return s
}

const at = (x, s) => clamp((x - s.end) / (s.vw - 2 * s.end), 0, 1)
const railY = (x, s) => s.top + 4 * s.sag * at(x, s) * (1 - at(x, s))
// where the inside of a hook rests: the top of the rod
const hookY = (x, s) => railY(x, s) - s.rod / 2

// How far a piece slides to make room for the active one, dying away with distance.
function partFor(index, active, size) {
  if (active == null || index === active) return 0
  const d = index - active
  return Math.sign(d) * size.part * 0.85 ** (Math.abs(d) - 1)
}

function Piece({ piece, index, count, intro, active, hidden, size, scrollX, sway, sim, reduced, register, onFocus, onKeyOpen }) {
  const { w, h, pitch, forward } = size
  const facing = active === index
  const targetX = partFor(index, active, size)
  const restLean = LEAN[index % LEAN.length]

  const x = useMotionValue(0)
  // how far the piece still is from its place while it enters; off-screen until the photos are in
  const enter = useMotionValue(intro === 'done' ? 0 : size.vw * 3)
  const shift = useTransform(() => x.get() + enter.get())
  const scale = useMotionValue(1)
  const lean = useMotionValue(restLean)
  const swing = useMotionValue(0)
  const [photo, setPhoto] = useState(false)
  const photoReady = useCallback(() => setPhoto(true), [])
  useLayoutEffect(() => sim.attach(index, swing), [sim, index, swing])
  // 0 = side-on, 1 = facing you. The photo swaps halfway, while it is edge-on.
  const front = facing || !piece.side
  const pose = useMotionValue(front ? 1 : 0)
  const sideTurn = useTransform(pose, (p) => p * 180)
  const frontTurn = useTransform(pose, (p) => (p - 1) * 180)
  const sideShow = useTransform(pose, (p) => (p < 0.5 ? 1 : 0))
  const frontShow = useTransform(pose, (p) => (p < 0.5 ? 0 : 1))
  useEffect(() => {
    if (reduced) {
      pose.jump(front ? 1 : 0)
      return
    }
    const run = animate(pose, front ? 1 : 0, TURN)
    return () => run.stop()
  }, [front, reduced, pose])
  // Height comes from wherever the hook is on screen right now, so the piece
  // rides the rod while it parts and while the rail scrolls under it.
  const base = size.pad + (index + 0.5) * pitch
  const geo = useRef()
  geo.current = { base, size }
  const y = useTransform(() => hookY(geo.current.base + x.get() + enter.get() - scrollX.get(), geo.current.size))
  useEffect(() => {
    if (intro === 'wait') return
    if (intro === 'done') return enter.jump(0)
    const { base, size } = geo.current
    const left = base - scrollX.get() - size.w / 2
    if (left + size.w < 0) return enter.jump(0)
    const rank = Math.min(count - 1, Math.max(0, Math.round((left + size.w * 0.75) / size.pitch)))
    const delay = rank * ENTER.stagger
    enter.jump(Math.max(0, size.vw - left))
    const run = animate(enter, 0, { duration: ENTER.duration, delay, ease: ENTER.ease })
    // the hem trails while it travels, then carries on past when the hook stops
    sim.kick(index, ENTER.lag, delay + 0.05)
    sim.kick(index, ENTER.stop, delay + ENTER.duration * 0.42)
    return () => run.stop()
  }, [intro, count, index, enter, scrollX, sim])
  const rotate = useTransform(
    () =>
      lean.get() +
      swing.get() +
      sway.get() * (facing ? 0.45 : 1),
  )
  useLayoutEffect(() => {
    // the transforms only recompute when a motion value changes; a resize isn't one
    y.set(hookY(base + x.get() - scrollX.get(), size))
  }, [base, size, x, enter, y, scrollX])
  const wasFacing = useRef(facing)
  const wasHidden = useRef(hidden)
  // hangs still while it is away in the detail view, and lands with a small swing
  useLayoutEffect(() => {
    const landed = wasHidden.current && !hidden
    wasHidden.current = hidden
    sim.pin(index, hidden)
    if (landed) sim.kick(index, PHYS.land)
  }, [hidden, index, sim])

  // Each effect only runs when its own target changes.
  useEffect(() => {
    const came = facing && !wasFacing.current
    wasFacing.current = facing
    if (reduced) {
      scale.jump(1)
      lean.jump(facing ? 0 : restLean)
      return
    }
    // the little swing on the hook as it comes forward
    if (came) sim.kick(index, PHYS.turn)
    const runs = [
      animate(scale, facing ? forward : 1, SWING),
      animate(lean, facing ? 0 : restLean, SWING),
    ]
    return () => runs.forEach((r) => r.stop())
  }, [facing, reduced, restLean, forward, scale, lean, sim, index])

  useEffect(() => {
    if (reduced) {
      x.jump(targetX)
      return
    }
    const run = animate(x, targetX, SHIFT)
    return () => run.stop()
  }, [targetX, reduced, x])

  useLayoutEffect(
    () => register(piece.code, { x, y, scale, rotate, pose }),
    [register, piece.code, x, y, scale, rotate, pose],
  )

  // middle of the rail hangs in front, the ends tuck behind their inner neighbour
  const depth = count - Math.round(Math.abs(index - (count - 1) / 2))

  return (
    <li
      className={`pointer-events-none relative shrink-0 ${size.phone ? '' : 'snap-center'}`}
      style={{ width: pitch, zIndex: facing ? 9999 : depth }}
    >
      <motion.div
        className="absolute"
        style={{
          left: (pitch - w) / 2,
          top: -h * HOOK_Y,
          width: w,
          height: h,
          x: shift,
          y,
          scale,
          rotate,
          originX: 0.5,
          originY: HOOK_Y,
          opacity: hidden ? 0 : 1,
          willChange: 'transform',
        }}
      >
        <button
          type="button"
          data-code={piece.code}
          aria-label={`${piece.name}, ${piece.sold ? 'sold' : `₹${piece.price}`}, size ${piece.size}. Open`}
          aria-haspopup="dialog"
          onFocus={(e) => e.currentTarget.matches(':focus-visible') && onFocus(index)}
          onClick={(e) => e.detail === 0 && onKeyOpen(piece)}
          className="peer absolute inset-0 rounded-lg outline-none"
        />
        <span className="absolute inset-x-[34%] bottom-[7%] z-10 h-[3px] rounded-full bg-red opacity-0 peer-focus-visible:opacity-100" />
        {/* static soft shadow onto whatever hangs behind; never animated */}
        <Hook onRod show={photo} />
        {piece.side && (
          <motion.div className="absolute inset-0" style={{ rotateY: sideTurn, opacity: sideShow, transformPerspective: 1400 }}>
            <div className="absolute inset-0" style={SHADOW}>
              <Garment src={piece.side} hook={false} eager onReady={photoReady} />
            </div>
          </motion.div>
        )}
        <motion.div className="absolute inset-0" style={{ rotateY: frontTurn, opacity: frontShow, transformPerspective: 1400 }}>
          <div className="absolute inset-0" style={SHADOW}>
            {(intro !== 'wait' || front || !piece.side || index === Math.floor((count - 1) / 2)) && (
              <Garment src={piece.front} hook={false} eager onReady={piece.side ? undefined : photoReady} />
            )}
          </div>
        </motion.div>
      </motion.div>
    </li>
  )
}

// Matte black tube in two round wall flanges. It never moves, so the soft shadow is
// just a few stacked translucent strokes rather than a filter.
function Rod({ size }) {
  const { vw, top, sag, end, rod, phone } = size
  const d = `M${end} ${top} Q${vw / 2} ${top + 2 * sag} ${vw - end} ${top}`
  const rx = phone ? 5 : rod * 0.95 // wall flange, seen slightly from the side
  const ry = Math.min(rod * 1.5, top - 1)
  const slope = (Math.atan((4 * sag) / (vw - 2 * end)) * 180) / Math.PI
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 overflow-visible"
      width={vw}
      height={top + sag + rod + 12}
      fill="none"
    >
      <defs>
        <radialGradient id="rod-flange" cx=".4" cy=".3" r=".8">
          <stop offset="0" stopColor="#303030" />
          <stop offset=".6" stopColor="#1f1f1f" />
          <stop offset="1" stopColor="#131313" />
        </radialGradient>
        <linearGradient id="rod-socket" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#242424" />
          <stop offset=".25" stopColor="#393939" />
          <stop offset=".55" stopColor="#1f1f1f" />
          <stop offset="1" stopColor="#111111" />
        </linearGradient>
      </defs>
      {[
        [1, 0.05, 5],
        [3.5, 0.032, 6],
        [7, 0.022, 7],
        [12, 0.014, 8],
      ].map(([spread, alpha, drop]) => (
        <g key={spread} fill={`rgb(10 10 10 / ${alpha})`}>
          <path d={d} fill="none" stroke={`rgb(10 10 10 / ${alpha})`} strokeWidth={rod + spread} transform={`translate(0 ${drop})`} />
          {[end, vw - end].map((cx) => (
            <ellipse key={cx} cx={cx} cy={top + drop * 0.7} rx={rx + spread / 2} ry={ry + spread / 2} />
          ))}
        </g>
      ))}
      {[end, vw - end].map((cx) => (
        <ellipse key={cx} cx={cx} cy={top} rx={rx} ry={ry} fill="url(#rod-flange)" />
      ))}
      {/* one path stroked in layers, so the shading follows the curve */}
      <path d={d} stroke="#1b1b1b" strokeWidth={rod} />
      <path d={d} stroke="#232323" strokeWidth={rod * 0.66} transform={`translate(0 ${-rod * 0.1})`} />
      <path d={d} stroke="#2d2d2d" strokeWidth={rod * 0.36} transform={`translate(0 ${-rod * 0.2})`} />
      <path d={d} stroke="rgb(255 255 255 / .13)" strokeWidth={Math.max(0.8, rod * 0.14)} transform={`translate(0 ${-rod * 0.24})`} />
      {[end, vw - end].map((cx, i) => {
        const dir = i ? -1 : 1
        const len = phone ? 6 : rod * 1.25 // socket the tube is seated in
        return (
          <rect
            key={cx}
            x={i ? cx - len : cx}
            y={top - rod / 2 - 1.2}
            width={len}
            height={rod + 2.4}
            rx="1.2"
            fill="url(#rod-socket)"
            transform={`rotate(${dir * slope} ${cx} ${top})`}
          />
        )
      })}
    </svg>
  )
}

const railHeight = (size) => Math.round(size.top + size.sag + size.h * size.forward + 24)

// The rod on its own, drawn while the stock is still on its way. Same size as a full rail,
// so nothing shifts when the jackets arrive.
export function EmptyRail() {
  const size = useSizes(8)
  return (
    <section aria-label="Pieces on the rail" aria-busy="true">
      <div className="relative" style={{ height: railHeight(size) }}>
        <Rod size={size} />
      </div>
      <div className="flex min-h-14 flex-col items-center px-6 text-center">
        {/* only said when it is taking a while */}
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }} className="pt-2 type-label text-muted">
          Bringing out the rail…
        </motion.p>
      </div>
    </section>
  )
}

// Nothing to hang: the rod with a few bare hangers on it, and the message where the jackets would be.
const BARE_TILT = [-5, 3, -1.5, 4, -3]

// Pushed on from the right and left swinging, exactly like a jacket.
function BareHanger({ index, x, w, size, sim, reduced }) {
  const h = Math.round(w / ASPECT)
  // decided once, so a later re-render in a hidden tab can't replay the slide
  const [still] = useState(() => reduced || document.hidden)
  // how far it still is from its place
  const enter = useMotionValue(still ? 0 : size.vw)
  const swing = useMotionValue(0)
  const geo = useRef()
  geo.current = { x, size, h }
  const left = useTransform(() => geo.current.x + enter.get() - w / 2)
  const top = useTransform(() => hookY(geo.current.x + enter.get(), geo.current.size) - geo.current.h * HOOK_Y)
  const rotate = useTransform(() => BARE_TILT[index] + swing.get())
  // a resize moves it without any motion value changing
  useLayoutEffect(() => {
    left.set(x + enter.get() - w / 2)
    top.set(hookY(x + enter.get(), size) - h * HOOK_Y)
  }, [x, w, h, size, enter, left, top])
  useLayoutEffect(() => sim.attach(index, swing), [sim, index, swing])
  useEffect(() => {
    if (still) return enter.jump(0)
    const delay = index * ENTER.stagger
    enter.jump(Math.max(0, geo.current.size.vw - (geo.current.x - w / 2)))
    const run = animate(enter, 0, { duration: ENTER.duration, delay, ease: ENTER.ease })
    sim.kick(index, ENTER.lag, delay + 0.05)
    sim.kick(index, ENTER.stop, delay + ENTER.duration * 0.42)
    return () => run.stop()
  }, [still]) // eslint-disable-line

  return (
    <motion.div
      aria-hidden="true"
      // its box is far taller than the hanger and reaches over the button below
      className="pointer-events-none absolute"
      style={{ left, top, rotate, width: w, height: h, originX: 0.5, originY: HOOK_Y }}
    >
      <Hook onRod />
      <svg viewBox="0 0 900 1000" className="absolute inset-0 h-full w-full overflow-visible" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M450 112 L118 318 Q70 352 128 352 H772 Q830 352 782 318 Z" stroke="#888888" strokeWidth="12" />
        <path d="M450 112 L118 318 Q70 352 128 352 H772 Q830 352 782 318 Z" stroke="#d6d6d6" strokeWidth="4" transform="translate(-1.5 -1.5)" />
      </svg>
    </motion.div>
  )
}

export function BareRail({ children }) {
  const size = useSizes(8)
  const reduced = useReducedMotion()
  const [sim] = useState(createSim)
  useEffect(() => () => sim.stop(), [sim])
  useLayoutEffect(() => sim.enable(!reduced), [sim, reduced])
  const n = size.phone ? 3 : 5
  // the last term keeps them from crossing on very narrow screens
  const w = Math.round(Math.min(size.phone ? Math.min(size.w * 0.45, 120) : Math.min(size.w * 0.62, 180), (size.vw - 40) / 3))
  const gap = Math.min(w * 1.2, (size.vw - 40 - w) / (n - 1))
  return (
    // as tall as the loading rail, so the heading doesn't move when it takes over
    <section aria-label="Pieces on the rail" className="flex flex-col" style={{ minHeight: railHeight(size) + 56 }}>
      <div className="relative" style={{ height: size.top + size.sag + Math.round((w / ASPECT) * 0.38) }}>
        <Rod size={size} />
        {Array.from({ length: n }, (_, i) => (
          <BareHanger key={i} index={i} x={size.vw / 2 + (i - (n - 1) / 2) * gap} w={w} size={size} sim={sim} reduced={reduced} />
        ))}
      </div>
      {/* the words ease in as the hangers arrive */}
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35, duration: 0.6, ease: 'easeOut' }}
        // in the middle of the room the jackets would take, so the page doesn't end in a blank
        className="my-auto flex flex-col items-center px-6 py-5 text-center [@media(max-height:640px)]:!py-2"
      >
        {children}
      </motion.div>
    </section>
  )
}

// On a phone the clothes must not scroll natively: their height on the curved rod is
// computed in JS, which runs a frame behind a swipe, and the hooks would bob off the rod.
// So the list is pinned and moved by the same value as the heights, and the native
// scroller only provides the momentum and the snap points.
function Track({ size, n, children }) {
  if (!size.phone) return children
  return (
    <div className="relative" style={{ width: n * size.pitch + 2 * size.pad, overflowX: 'clip' }}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} aria-hidden="true" className="pointer-events-none absolute top-0 h-px snap-center" style={{ left: size.pad + i * size.pitch, width: size.pitch }} />
      ))}
      {children}
    </div>
  )
}

export function Rail({ pieces, onReady, openCode, hiddenCodes, onOpen, geometry }) {
  const scroller = useRef(null)
  const size = useSizes(pieces.length)
  const reduced = useReducedMotion()
  const [hover, setHover] = useState(null)
  const [centre, setCentre] = useState(0)
  // 'wait' until the photos are in, 'run' while the jackets come on, then 'done'
  const [intro, setIntro] = useState(() => (reduced || document.hidden ? 'done' : 'wait'))
  useEffect(() => {
    if (reduced) return setIntro('done')
    let live = true
    let timer
    // wait for the photos that will be on screen (and, on a phone, the front of the one
    // that turns to face you). A very bad connection gets the animation after 12s anyway.
    const mid = Math.floor((pieces.length - 1) / 2)
    const seen = size.phone
      ? pieces.slice(Math.max(0, mid - 2), mid + 3)
      : pieces.filter((_, i) => size.pad + i * size.pitch < size.vw + size.w)
    const urls = seen.map((p) => p.side || p.front)
    if (size.phone) urls.push(pieces[mid].front)
    const photos = urls.map((url) => {
      const img = new Image()
      img.fetchPriority = 'high'
      img.src = url
      return img.decode().catch(() => {})
    })
    // The rest of the page waits for these, so they don't compete, but not for long: on a slow
    // connection there would be nothing to scroll down to.
    const unblock = setTimeout(() => onReady?.(), 3500)
    Promise.race([Promise.all(photos), new Promise((ok) => setTimeout(ok, 12000))]).then(() => {
      if (!live) return
      setIntro((v) => (v === 'done' ? v : 'run'))
      timer = setTimeout(() => setIntro('done'), (ENTER.duration + (pieces.length - 1) * ENTER.stagger + 0.05) * 1000)
    })
    return () => {
      live = false
      clearTimeout(timer)
      clearTimeout(unblock)
    }
  }, [reduced]) // eslint-disable-line
  useEffect(() => {
    if (intro !== 'wait') onReady?.()
  }, [intro, onReady])
  // Phone: whichever piece is in the middle faces you. Wider: whichever is hovered or focused.
  // Nobody faces you until they have all arrived.
  const active = intro !== 'done' ? null : size.phone ? centre : hover
  const activeRef = useRef(null)
  activeRef.current = active
  const items = useRef(new Map())
  const [sim] = useState(createSim)
  useEffect(() => () => sim.stop(), [sim])
  useLayoutEffect(() => sim.enable(!reduced), [sim, reduced])
  // Jackets shoved aside (or sliding back) swing from it, a beat later and a bit
  // less the further they are from the one that turned.
  const lastActive = useRef(active)
  const pointer = useRef(null) // last mouse position over the rail, and how fast it was going
  useEffect(() => {
    const was = lastActive.current
    lastActive.current = active
    sim.face(active)
    if (was === active) return
    const source = active ?? was
    // in a fast swipe the cursor is what moves them, so the shove stays out of its way
    const p = pointer.current
    const calm = p && performance.now() - p.t < 150 ? 1 / (1 + p.speed ** 2) : 1
    for (let i = 0; i < pieces.length; i++) {
      if (i === active) continue
      const a = partFor(i, was, size)
      const b = partFor(i, active, size)
      if (Math.abs(b - a) < 3) continue
      const out = Math.abs(b) >= Math.abs(a) ? -Math.sign(b - a) : Math.sign(b - a)
      const steps = Math.max(0, Math.abs(i - source) - 1)
      sim.kick(i, out * PHYS.push * calm * Math.abs(b - a) * PHYS.pushFalloff ** steps, steps * PHYS.ripple)
    }
  }, [active, size, pieces.length, sim])
  // Scrolling the page knocks the jackets a little, and they settle by themselves.
  useEffect(() => {
    if (intro !== 'done' || openCode || reduced) return
    let timer = 0
    let last = -Infinity
    const onScroll = () => {
      if (timer || performance.now() - last < PHYS.scrollEvery) return
      const y0 = window.scrollY
      const t0 = performance.now()
      // measure over a few frames, a single scroll event says nothing about speed
      timer = setTimeout(() => {
        timer = 0
        const box = scroller.current?.getBoundingClientRect()
        if (!box || box.bottom < 0 || box.top > window.innerHeight) return
        const speed = (window.scrollY - y0) / (performance.now() - t0)
        const over = Math.abs(speed) - PHYS.scrollDeadZone
        if (over <= 0) return
        last = performance.now()
        const kick = Math.sign(speed) * Math.min(PHYS.scrollMax, 5 + PHYS.scroll * over)
        for (let i = 0; i < pieces.length; i++)
          sim.kick(i, kick * (0.7 + 0.3 * ((i * 0.618034) % 1)), i * PHYS.ripple * 0.6)
      }, 90)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      clearTimeout(timer)
    }
  }, [intro, openCode, reduced, pieces.length, sim])
  const restoring = useRef(false)
  const openedByKey = useRef(false)
  const drag = useRef(null)
  const suppressClick = useRef(false)
  const [touch, setTouch] = useState(() => window.matchMedia('(hover: none)').matches)

  useEffect(() => {
    const mq = window.matchMedia('(hover: none)')
    const on = () => setTouch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const { scrollX } = useScroll({ container: scroller })
  const velocity = useVelocity(scrollX)
  const swayTarget = useTransform(velocity, [-2200, 0, 2200], [-5, 0, 5], { clamp: true })
  const swaySpring = useSpring(swayTarget, { stiffness: 110, damping: 7, mass: 0.8 })
  const still = useMotionValue(0)
  const track = useTransform(scrollX, (v) => -v)
  const sway = reduced ? still : swaySpring

  // On a phone, start in the middle of the rail so there is clothing on both sides.
  useLayoutEffect(() => {
    if (!size.phone) return
    const mid = Math.floor((pieces.length - 1) / 2)
    scroller.current.scrollLeft = mid * size.pitch
    scrollX.set(scroller.current.scrollLeft)
    setCentre(mid)
  }, [size.phone]) // eslint-disable-line

  useEffect(() => {
    if (!size.phone) return
    const pick = (v) => setCentre(clamp(Math.round(v / size.pitch), 0, pieces.length - 1))
    pick(scrollX.get())
    return scrollX.on('change', pick)
  }, [size.phone, size.pitch, pieces.length, scrollX])

  const register = useCallback((code, mv) => {
    items.current.set(code, mv)
    return () => items.current.delete(code)
  }, [])

  // Where a garment currently hangs on screen, so the detail view can travel from/to it.
  // left/top describe the unrotated box; it rotates about its hook, at the top centre.
  useLayoutEffect(() => {
    // `home`: where the piece will be hanging once everything has settled, for the way back
    geometry.current = (code, home = false) => {
      const btn = scroller.current?.querySelector(`[data-code="${code}"]`)
      const piece = pieces.find((p) => p.code === code)
      const mv = items.current.get(code)
      if (!btn || !mv) return null
      const li = btn.closest('li').getBoundingClientRect()
      const rest = home && !size.phone
      const s = rest ? 1 : mv.scale.get()
      const x = rest ? 0 : mv.x.get()
      const y = rest ? hookY(li.left + li.width / 2 - scroller.current.getBoundingClientRect().left, size) : mv.y.get()
      return {
        left: li.left + li.width / 2 - (size.w * s) / 2 + x,
        top: li.top + y - size.h * HOOK_Y * s,
        width: size.w * s,
        height: size.h * s,
        rotate: rest ? 0 : mv.rotate.get(),
        rail: true,
        side: !!piece.side && (rest || mv.pose.get() < 0.5),
        pose: rest || !piece.side ? null : mv.pose.get(),
        focus: () => {
          // Only keyboard users get focus back: for a mouse it would leave the piece
          // turned to the front with a focus mark. And it must not move the rail.
          if (!openedByKey.current) return
          restoring.current = true
          btn.focus({ preventScroll: true })
          restoring.current = false
        },
      }
    }
  }, [geometry, size, pieces])

  // while a piece is open the rail goes back to rest, so it closes onto a side-on piece
  useEffect(() => {
    if (openCode) setHover(null)
  }, [openCode])

  // Which piece is visually under the pointer. Uses where the pieces are heading rather
  // than where they are mid-spring, so hover doesn't flicker while neighbours slide.
  const indexAt = useCallback(
    (clientX, clientY) => {
      const el = scroller.current
      const box = el.getBoundingClientRect()
      const px = clientX - box.left
      const py = clientY - box.top
      const { w, h, pitch, pad, forward } = size
      const n = pieces.length
      const a = activeRef.current
      const hit = (i) => {
        const cx = pad + (i + 0.5) * pitch + partFor(i, a, size) - el.scrollLeft
        const top = railY(cx, size)
        const s = i === a ? forward : 1
        const half = i === a || !pieces[i].side ? w * HALF * s : Math.max(22, pitch / 2)
        return Math.abs(px - cx) <= half && py >= top - 6 && py <= top + h * 0.94 * s
      }
      if (a != null && a < n && hit(a)) return a
      // otherwise front to back: the middle of the rail hangs in front
      let best = null
      for (let i = 0; i < n; i++)
        if (hit(i) && (best == null || Math.abs(i - (n - 1) / 2) <= Math.abs(best - (n - 1) / 2))) best = i
      if (best != null) return best
      // the small gaps that parting can open belong to the facing piece
      if (a != null) {
        const sx = px + el.scrollLeft
        const top = railY(px, size)
        if (sx > pad && sx < pad + n * pitch && py > top && py < top + h * 0.9) return a
      }
      return null
    },
    [size, pieces],
  )

  // When the rail is wider than the screen, a vertical mouse wheel moves it;
  // at either end the page takes over again.
  useEffect(() => {
    const el = scroller.current
    const onWheel = (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      const d = e.deltaY * (e.deltaMode === 1 ? 32 : 1)
      const max = el.scrollWidth - el.clientWidth
      if (max <= 1 || (d < 0 && el.scrollLeft <= 0) || (d > 0 && el.scrollLeft >= max - 1)) return
      e.preventDefault()
      el.scrollLeft += d
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // A cursor passing through the jackets brushes each one it crosses, harder the faster it goes.
  const brush = (e) => {
    const p = pointer.current
    const fresh = p && e.timeStamp - p.t <= 120
    const speed = fresh ? Math.abs(e.clientX - p.x) / Math.max(8, e.timeStamp - p.t) : 0
    pointer.current = { x: e.clientX, t: e.timeStamp, speed }
    if (!fresh || e.clientX === p.x) return
    if (speed <= PHYS.brushDeadZone) return
    const kick = -Math.sign(e.clientX - p.x) * Math.min(PHYS.brushMax, PHYS.brush * (speed - PHYS.brushDeadZone))
    const el = scroller.current
    const box = el.getBoundingClientRect()
    const x0 = p.x - box.left
    const x1 = e.clientX - box.left
    const py = e.clientY - box.top
    for (let i = 0; i < pieces.length; i++) {
      const cx = size.pad + (i + 0.5) * size.pitch - el.scrollLeft // resting spot: parting must not dodge the cursor
      if (!((x0 < cx && cx <= x1) || (x1 <= cx && cx < x0))) continue
      const depth = (py - railY(cx, size)) / size.h
      if (depth < 0.02 || depth > 1) continue
      sim.kick(i, kick * (0.55 + 0.45 * depth)) // lower down is more leverage
    }
  }

  const coast = useRef(null)
  const onPointerDown = (e) => {
    coast.current?.stop()
    suppressClick.current = false
    if (e.pointerType !== 'mouse' || e.button !== 0 || !size.overflow) return
    drag.current = { startX: e.clientX, lastX: e.clientX, t: e.timeStamp, v: 0, moved: false }
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (d) {
      if (!d.moved) {
        if (Math.abs(e.clientX - d.startX) < 6) return
        d.moved = true
        suppressClick.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.style.scrollSnapType = 'none'
        e.currentTarget.style.cursor = 'grabbing'
        setHover(null)
      }
      const dx = e.clientX - d.lastX
      d.v = dx / Math.max(1, e.timeStamp - d.t)
      d.lastX = e.clientX
      d.t = e.timeStamp
      scroller.current.scrollLeft -= dx
      return
    }
    if (e.pointerType !== 'mouse' || openCode) return
    brush(e)
    const i = indexAt(e.clientX, e.clientY)
    e.currentTarget.style.cursor = i == null ? '' : 'pointer'
    if (!size.phone) setHover(i)
  }
  const endDrag = (e) => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    const el = scroller.current
    el.style.cursor = ''
    el.style.scrollSnapType = ''
    if (!reduced && e.timeStamp - d.t < 60 && Math.abs(d.v) > 0.15) {
      coast.current = animate(el.scrollLeft, el.scrollLeft - d.v * 280, {
        duration: 0.9,
        ease: [0.16, 1, 0.3, 1],
        onUpdate: (v) => (el.scrollLeft = v),
      })
    }
  }
  const onClick = (e) => {
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    if (e.detail === 0) return // keyboard: handled by the focused button
    const i = indexAt(e.clientX, e.clientY)
    if (i == null) return
    if (!size.phone) setHover(i)
    openedByKey.current = false
    onOpen(pieces[i])
  }

  const focusPiece = useCallback(
    (i) => {
      setHover(i)
      if (restoring.current) return
      const el = scroller.current
      el.scrollTo({ left: size.pad + (i + 0.5) * size.pitch - el.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' })
    },
    [size.pad, size.pitch, reduced],
  )
  const keyOpen = useCallback(
    (p) => {
      setHover(pieces.indexOf(p))
      openedByKey.current = true
      onOpen(p)
    },
    [pieces, onOpen],
  )

  const shown = active != null ? pieces[active] : null
  const n = pieces.length
  const hint = touch
    ? size.phone
      ? 'swipe to browse'
      : 'tap a piece'
    : size.phone
      ? 'scroll or drag to browse'
      : size.overflow
        ? 'hover to look, scroll or drag to browse'
        : 'hover to look, click to open'

  return (
    <section aria-label="Pieces on the rail">
      <div className="relative">
        {/* the rod stays put; the clothes move along it */}
        <Rod size={size} />
        <div
          ref={scroller}
          className={`rail-scroll relative isolate overflow-y-hidden ${intro === 'done' ? 'overflow-x-auto' : 'pointer-events-none overflow-x-hidden'}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={(e) => {
            pointer.current = null
            if (e.pointerType === 'mouse' && !drag.current && !openCode) setHover(null)
          }}
          onClick={onClick}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setHover(null)
          }}
        >
          <Track size={size} n={n} x={track}>
          <motion.ul
            className={size.phone ? 'sticky left-0 flex' : 'flex'}
            style={{
              x: size.phone ? track : 0,
              boxSizing: 'content-box',
              // phone: one screen wide, so it has room to stick; the pieces overflow it
              width: size.phone ? size.vw - 2 * size.pad : n * size.pitch,
              paddingInline: size.pad,
              height: railHeight(size),
            }}
          >
            {pieces.map((p, i) => (
              <Piece
                key={p.code}
                piece={p}
                index={i}
                count={n}
                intro={intro}
                active={active}
                hidden={hiddenCodes.includes(p.code)}
                size={size}
                scrollX={scrollX}
                sway={sway}
                sim={sim}
                reduced={reduced}
                register={register}
                onFocus={focusPiece}
                onKeyOpen={keyOpen}
              />
            ))}
          </motion.ul>
          </Track>
        </div>
      </div>

      <div className="flex min-h-14 flex-col items-center px-6 text-center" aria-live="polite">
        {intro === 'wait' ? (
          <p className="animate-pulse pt-2 type-label text-muted motion-reduce:animate-none">Bringing out the rail…</p>
        ) : shown ? (
          <motion.div key={shown.code} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1.5">
            <p className="basis-full font-display text-2xl font-extrabold uppercase leading-none [@media(max-height:500px)]:basis-auto">{shown.name}</p>
            <p className="type-meta">
              Size {shown.size}
            </p>
            <p className="font-display text-3xl font-extrabold leading-none">
              <span className={shown.sold ? 'text-muted line-through' : 'text-red'}>₹{shown.price.toLocaleString('en-IN')}</span>
              {shown.sold && <span className="ml-2 bg-red px-1.5 text-lg uppercase text-ink">Sold</span>}
            </p>
          </motion.div>
        ) : (
          <p className="pt-2 type-label text-muted">
            {n} {n === 1 ? 'piece' : 'pieces'} on the rail · {hint}
          </p>
        )}
      </div>
    </section>
  )
}
