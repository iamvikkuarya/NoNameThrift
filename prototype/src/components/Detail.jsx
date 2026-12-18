import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { ASPECT, Garment, Hook } from './Garment.jsx'

// same soft shadow as on the rail and the grid, so nothing pops when a piece takes off or lands
const SHADOW = { filter: 'drop-shadow(0 3px 6px rgb(10 10 10 / .16))' }

const TRAVEL = { type: 'spring', stiffness: 190, damping: 25, mass: 0.9 }
const HOME = { type: 'spring', stiffness: 260, damping: 31, mass: 0.8 }
const TURN = { type: 'spring', stiffness: 90, damping: 13, mass: 1 }
// back -> front, before a piece showing its back is closed
const UNFLIP = { duration: 0.45, ease: [0.45, 0, 0.25, 1] }
// side <-> front during the trip to and from the rail
const POSE = { duration: 0.42, ease: [0.45, 0, 0.25, 1] }

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // http:// on a LAN address has no Clipboard API; fall back.
    const t = document.createElement('textarea')
    t.value = text
    t.style.position = 'fixed'
    t.style.opacity = '0'
    ;(document.querySelector('[role="dialog"]') ?? document.body).appendChild(t)
    t.select()
    const ok = document.execCommand('copy')
    t.remove()
    return ok
  }
}

export function Detail({ id, piece, from, instant, closing: isClosing, flights, closers, geometry, onClosing, onCovered, onClosed }) {
  const reduced = useReducedMotion()
  // the large view's resting place; never transformed, so it is safe to measure
  const slot = useRef(null)
  const dialog = useRef(null)
  const closeBtn = useRef(null)
  const closing = useRef(false)
  const alive = useRef(false)

  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const scale = useMotionValue(1)
  const rotate = useMotionValue(0)
  const turn = useMotionValue(0)
  const veil = useMotionValue(0)
  const info = useMotionValue(0)
  const art = useMotionValue(0)
  const frontFade = useMotionValue(1)
  const backFade = useMotionValue(0)
  // Same turn as on the rail: 0 = side-on, 1 = facing you, photos swap while edge-on.
  const pose = useMotionValue(1)
  // 1 = hook curled over the rail's rod, 0 = hanging free
  const rod = useMotionValue(0)
  const sideTurn = useTransform(pose, (p) => p * 180)
  const frontTurn = useTransform(pose, (p) => (p - 1) * 180)
  const sideShow = useTransform(pose, (p) => (p < 0.5 ? 1 : 0))
  const frontShow = useTransform(pose, (p) => (p < 0.5 ? 0 : 1))

  const [showBack, setShowBack] = useState(false)
  const [copied, setCopied] = useState(null)

  // where the garment is on screen right now, for a view that takes over mid-flight
  useLayoutEffect(() => {
    const map = flights.current
    map.set(id, () => {
      const r = slot.current.getBoundingClientRect()
      return {
        left: r.left + r.width / 2 + x.get() - (r.width * scale.get()) / 2,
        top: r.top + y.get(),
        width: r.width * scale.get(),
        rotate: rotate.get(),
        pose: pose.get(),
        rail: rod.get() > 0.5,
      }
    })
    return () => map.delete(id)
  }, [id, flights, x, y, scale, rotate, pose, rod])

  const fromRail = useCallback((home = false) => {
    const g = (!home && from) || geometry.current?.(piece.code, home)
    const r = slot.current.getBoundingClientRect()
    if (!g) return null
    // Both boxes scale and rotate from their top centre, which is where the hook is.
    return {
      x: g.left + g.width / 2 - (r.left + r.width / 2),
      y: g.top - r.top,
      scale: g.width / r.width,
      rotate: g.rotate,
      side: g.side,
      rail: g.rail,
      pose: g.pose,
    }
  }, [geometry, piece.code, from])

  useLayoutEffect(() => {
    const runs = []
    alive.current = true
    art.jump(1)
    if (instant) {
      // arrived by a browser gesture, which has already done the animating
      veil.jump(1)
      info.jump(1)
    } else if (reduced) {
      art.jump(0)
      runs.push(animate(art, 1, { duration: 0.25 }))
    } else {
      const f = fromRail()
      if (f) {
        x.jump(f.x)
        y.jump(f.y)
        scale.jump(f.scale)
        rotate.jump(f.rotate)
        if (f.rail) {
          rod.jump(1)
          runs.push(animate(rod, 0, POSE))
        }
        // picks up wherever the piece is in its turn, side-on or halfway round
        if (f.pose != null && f.pose < 1) {
          pose.jump(Math.max(0, f.pose))
          runs.push(animate(pose, 1, POSE))
        }
        runs.push(animate(x, 0, TRAVEL), animate(y, 0, TRAVEL), animate(scale, 1, TRAVEL), animate(rotate, 0, TRAVEL))
      }
    }
    if (!instant) runs.push(animate(veil, 1, { duration: 0.3 }), animate(info, 1, { duration: 0.35, delay: reduced ? 0 : 0.16 }))
    closeBtn.current.focus({ preventScroll: true })
    return () => {
      // StrictMode runs this effect twice on mount. Put everything back to rest so the
      // second run starts from the same state as the first.
      alive.current = false
      runs.forEach((r) => r.stop())
      x.jump(0)
      y.jump(0)
      scale.jump(1)
      rotate.jump(0)
      pose.jump(1)
      rod.jump(0)
      veil.jump(0)
      info.jump(0)
    }
  }, []) // eslint-disable-line

  useEffect(() => {
    onCovered(id, veil.get() > 0.99)
    return veil.on('change', (v) => onCovered(id, v > 0.99))
  }, [id, veil, onCovered])

  const close = useCallback(async (opts) => {
    if (closing.current) return
    closing.current = true
    // a back swipe: the landing page is already on screen, so just be gone
    if (opts?.instant) return flushSync(() => onClosed(id))
    // Close, Escape and clicking away give back the history entry that opening added
    if (history.state?.piece === piece.code) history.back()
    // let clicks and hovers through to the rail while the piece flies home
    dialog.current.style.pointerEvents = 'none'
    // if they scrolled down to the close-up, bring the piece back into view before it leaves
    const el = dialog.current
    if (!reduced && el.scrollTop > 0) {
      await animate(el.scrollTop, 0, { duration: 0.3, ease: [0.45, 0, 0.25, 1], onUpdate: (v) => (el.scrollTop = v) })
      if (!alive.current) return
    }
    // a piece showing its back comes round to the front first, then closes like any other
    if (!reduced && turn.get() !== 0) {
      setShowBack(false)
      await animate(turn, 0, UNFLIP)
      if (!alive.current) return
    }
    onClosing(id)
    animate(info, 0, { duration: 0.15 })
    animate(veil, 0, { duration: 0.32, delay: reduced ? 0 : 0.08 })
    const f = reduced ? null : fromRail(true)
    if (f) {
      await Promise.all([
        // turns side-on while it flies home
        f.side && animate(pose, 0, { ...POSE, delay: 0.1 }),
        f.rail && animate(rod, 1, { ...POSE, delay: 0.1 }),
        animate(x, f.x, HOME),
        animate(y, f.y, HOME),
        animate(scale, f.scale, HOME),
        animate(rotate, f.rotate, HOME),
      ])
    } else {
      await animate(art, 0, { duration: 0.22 })
    }
    // a piece opened in the meantime has replaced this view
    if (alive.current) onClosed(id)
  }, [id, piece.code, reduced, fromRail, onClosing, onClosed, info, veil, art, x, y, scale, rotate, turn])

  useEffect(() => {
    const map = closers.current
    map.set(id, close)
    return () => map.delete(id)
  }, [id, closers, close])

  useEffect(() => {
    const onKey = (e) => {
      if (closing.current) return
      if (e.key === 'Escape') close()
      if (e.key !== 'Tab') return
      const f = [...dialog.current.querySelectorAll('a[href], button')]
      const i = f.indexOf(document.activeElement)
      if (e.shiftKey && i <= 0) {
        e.preventDefault()
        f[f.length - 1].focus()
      } else if (!e.shiftKey && (i === -1 || i === f.length - 1)) {
        e.preventDefault()
        f[0].focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [close])

  const flip = () => {
    if (closing.current) return
    const next = !showBack
    setShowBack(next)
    if (reduced) {
      animate(frontFade, next ? 0 : 1, { duration: 0.3 })
      animate(backFade, next ? 1 : 0, { duration: 0.3 })
    } else animate(turn, next ? 180 : 0, TURN)
  }

  const message = `Hi! I'm interested in ${piece.code} (${piece.name}). Is it still available?`
  // Instagram on iPhone ignores the text in the link, so the message goes on the clipboard too.
  // Copying has to start inside the tap itself; the link then opens as usual.
  const onOrder = async () => {
    setCopied((await copy(message)) ? 'ok' : 'fail')
  }

  const face = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }
  const btn =
    'inline-flex h-12 items-center justify-center gap-2 px-6 text-[13px] font-semibold uppercase tracking-[0.08em] transition-transform duration-200 active:scale-[0.98] outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper'
  const label = 'type-label text-muted'
  const rows = [
    ['Size', piece.size],
    ['Fits', piece.fits],
    ['Fabric', piece.fabric],
    ['Condition', piece.condition],
    ['Shipping', 'Free, pan-India'],
  ].filter(([, v]) => v)

  return (
    <div
      ref={dialog}
      role={isClosing ? undefined : 'dialog'}
      aria-modal={isClosing ? undefined : true}
      aria-labelledby="piece-name"
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-contain"
    >
      <motion.div aria-hidden="true" className="fixed inset-0 bg-paper" style={{ opacity: veil }} onClick={close} />

      {/* phones: a strip behind Close, so scrolled text never runs under the button */}
      <motion.div aria-hidden="true" style={{ opacity: info }} className="pointer-events-none fixed inset-x-0 top-0 z-[15] h-[68px] bg-paper md:hidden [@media(max-height:500px)]:!block [@media(max-height:500px)]:!h-[60px]" />

      <motion.button
        ref={closeBtn}
        type="button"
        onClick={close}
        style={{ opacity: info }}
        className={`${btn} fixed right-5 top-4 z-20 !h-9 border border-ink bg-white !px-3 !text-[10px] before:absolute before:-inset-1 md:!h-11 md:!px-4 md:!text-xs md:right-10 md:top-5 [@media(max-height:640px)]:!top-2.5`}
      >
        Close
      </motion.button>

      {/* the layout covers the veil, so clicks on its empty space close the view */}
      <div
        onClick={(e) => e.target === e.currentTarget && close()}
        className="relative mx-auto grid min-h-full max-w-6xl content-start items-start gap-x-12 gap-y-6 px-5 pb-16 pt-20 md:grid-cols-[1.1fr_1fr] md:grid-rows-[auto_1fr] md:px-10 lg:gap-x-16">
        <div className="relative z-10 flex flex-col items-center gap-4 md:col-start-1">
          <div ref={slot} className="relative w-full max-w-[min(100%,58svh)] [@media(max-height:500px)]:!max-w-[50svh]" style={{ aspectRatio: ASPECT }}>
          <motion.div
            className="absolute inset-0"
            style={{ x, y, scale, rotate, opacity: art, originX: 0.5, originY: 0 }}
          >
              {/* outside the turning layers, like on the rail */}
              <Hook rod={rod} />
              <div className="absolute inset-0" style={SHADOW}>
              {piece.side && !reduced && (
                <motion.div aria-hidden="true" className="absolute inset-0" style={{ rotateY: sideTurn, opacity: sideShow, transformPerspective: 1400 }}>
                  <Garment eager hook={false} src={piece.side} />
                </motion.div>
              )}
              {reduced ? (
                <>
                  <motion.div className="absolute inset-0" style={{ opacity: frontFade }}>
                    <Garment eager hook={false} src={piece.front} alt={showBack ? '' : `${piece.name}, front`} />
                  </motion.div>
                  {piece.back && (
                    <motion.div className="absolute inset-0" style={{ opacity: backFade }}>
                      <Garment eager hook={false} src={piece.back} alt={showBack ? `${piece.name}, back` : ''} />
                    </motion.div>
                  )}
                </>
              ) : (
                <motion.div className="absolute inset-0" style={{ rotateY: frontTurn, opacity: frontShow, transformPerspective: 1400 }}>
                  <motion.div className="absolute inset-0" style={{ ...face, rotateY: turn, transformPerspective: 1400 }}>
                    <Garment eager hook={false} src={piece.front} alt={showBack ? '' : `${piece.name}, front`} />
                  </motion.div>
                  {piece.back && <BackFace turn={turn} face={face} piece={piece} showBack={showBack} />}
                </motion.div>
              )}
              </div>
          </motion.div>
          </div>

          {piece.back && (
            <motion.button
              type="button"
              onClick={flip}
              style={{ opacity: info }}
              className={`${btn} !h-11 border border-ink bg-white !px-4 !text-[11px]`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.500 6.2L3 16M3 21v-5h5" />
              </svg>
              {showBack ? 'See the front' : 'See the back'}
            </motion.button>
          )}
        </div>

        <motion.div style={{ opacity: info }} className="w-full md:col-start-2 md:row-span-2 md:row-start-1">
          <p className={label}>{piece.code} · one of one</p>
          <h2 id="piece-name" className="mt-3 text-balance font-display text-5xl font-extrabold uppercase leading-[0.88] md:text-6xl lg:text-7xl">
            {piece.name}
          </h2>
          <p className="mt-4 flex items-center gap-3 font-display text-4xl font-bold">
            <span className={piece.sold ? 'text-muted line-through decoration-2' : ''}>₹{piece.price.toLocaleString('en-IN')}</span>
            {piece.sold && <span className="bg-red px-3 py-1 text-2xl font-extrabold uppercase leading-none tracking-[0.06em] text-ink">Sold</span>}
          </p>
          {piece.about && <p className="mt-4 max-w-md text-lg leading-snug text-muted">{piece.about}</p>}
          <dl className="mt-6 grid gap-2.5">
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[7rem_1fr] items-baseline">
                <dt className={label}>{k}</dt>
                <dd className="text-sm">{v}</dd>
              </div>
            ))}
          </dl>
          {piece.flaws && (
            <div className="mt-6 max-w-md">
              <p className={label}>Flaws, honestly</p>
              <p className="mt-2 text-sm">{piece.flaws}</p>
            </div>
          )}
          {piece.sold ? (
            <div className="mt-6 grid gap-4">
              <p className="text-sm text-muted">This one found a home. Every piece is one of one, so it won't be back.</p>
              <a href="https://www.instagram.com/noname.thrift04/" target="_blank" rel="noopener noreferrer" className={`${btn} border border-ink`}>
                Follow for the next one <span aria-hidden="true">→</span>
              </a>
            </div>
          ) : (
          <>
          <div className="mt-6 grid">
            <a
              href={`https://ig.me/m/noname.thrift04?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onOrder}
              className={`${btn} bg-red text-ink`}
            >
              DM to order <span aria-hidden="true">→</span>
            </a>
          </div>
          <p className="mt-4 text-sm text-muted" aria-live="polite">
            {copied === 'ok'
              ? 'Message copied. In the chat, paste it and hit send.'
              : copied === 'fail'
                ? `Tell us ${piece.code} in the chat so we know which one you want.`
                : 'We copy the message for you. In the chat, paste it and hit send.'}
          </p>
          </>
          )}
        </motion.div>

        {piece.closeup && (
          <motion.figure style={{ opacity: info }} className="relative aspect-square w-full overflow-hidden bg-ink md:col-start-1 md:row-start-2">
            <img src={piece.closeup} alt={`${piece.name}, close-up of the fabric`} draggable={false} className="h-full w-full object-cover" />
            <figcaption className="absolute bottom-4 left-4 type-label text-white">Up close</figcaption>
          </motion.figure>
        )}
      </div>
    </div>
  )
}

function BackFace({ turn, face, piece, showBack }) {
  const rotateY = useMotionValue(turn.get() - 180)
  useEffect(() => turn.on('change', (v) => rotateY.set(v - 180)), [turn, rotateY])
  return (
    <motion.div className="absolute inset-0" style={{ ...face, rotateY, transformPerspective: 1400 }}>
      <Garment eager hook={false} src={piece.back} alt={showBack ? `${piece.name}, back` : ''} />
    </motion.div>
  )
}
