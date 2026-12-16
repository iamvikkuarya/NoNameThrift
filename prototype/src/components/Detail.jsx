import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { ASPECT, Garment } from './Garment.jsx'

const TRAVEL = { type: 'spring', stiffness: 190, damping: 25, mass: 0.9 }
const HOME = { type: 'spring', stiffness: 260, damping: 31, mass: 0.8 }
const TURN = { type: 'spring', stiffness: 90, damping: 13, mass: 1 }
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

export function Detail({ piece, geometry, onClosing, onClosed }) {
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
  const sideTurn = useTransform(pose, (p) => p * 180)
  const frontTurn = useTransform(pose, (p) => (p - 1) * 180)
  const sideShow = useTransform(pose, (p) => (p < 0.5 ? 1 : 0))
  const frontShow = useTransform(pose, (p) => (p < 0.5 ? 0 : 1))

  const [showBack, setShowBack] = useState(false)
  const [copied, setCopied] = useState(null)

  const fromRail = useCallback((home = false) => {
    const g = geometry.current?.(piece.code, home)
    const r = slot.current.getBoundingClientRect()
    if (!g) return null
    // Both boxes scale and rotate from their top centre, which is where the hook is.
    return {
      x: g.left + g.width / 2 - (r.left + r.width / 2),
      y: g.top - r.top,
      scale: g.width / r.width,
      rotate: g.rotate,
      side: g.side,
      pose: g.pose,
    }
  }, [geometry, piece.code])

  useLayoutEffect(() => {
    const runs = []
    alive.current = true
    art.jump(1)
    if (reduced) {
      art.jump(0)
      runs.push(animate(art, 1, { duration: 0.25 }))
    } else {
      const f = fromRail()
      if (f) {
        x.jump(f.x)
        y.jump(f.y)
        scale.jump(f.scale)
        rotate.jump(f.rotate)
        // picks up wherever the piece is in its turn, side-on or halfway round
        if (f.pose != null && f.pose < 1) {
          pose.jump(Math.max(0, f.pose))
          runs.push(animate(pose, 1, POSE))
        }
        runs.push(animate(x, 0, TRAVEL), animate(y, 0, TRAVEL), animate(scale, 1, TRAVEL), animate(rotate, 0, TRAVEL))
      }
    }
    runs.push(animate(veil, 1, { duration: 0.3 }), animate(info, 1, { duration: 0.35, delay: reduced ? 0 : 0.16 }))
    closeBtn.current.focus({ preventScroll: true })
    document.documentElement.style.overflow = 'hidden'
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
      veil.jump(0)
      info.jump(0)
      document.documentElement.style.overflow = ''
    }
  }, []) // eslint-disable-line

  const close = useCallback(async () => {
    if (closing.current) return
    closing.current = true
    // let clicks and hovers through to the rail while the piece flies home
    dialog.current.style.pointerEvents = 'none'
    onClosing()
    animate(info, 0, { duration: 0.15 })
    animate(veil, 0, { duration: 0.32, delay: reduced ? 0 : 0.08 })
    const f = reduced ? null : fromRail(true)
    if (f) {
      // turn the short way back to the front before hanging it up again
      animate(turn, 0, HOME)
      await Promise.all([
        // turns side-on while it flies home; a piece showing its back comes round first
        f.side && animate(pose, 0, { ...POSE, delay: Math.abs(turn.get()) > 60 ? 0.26 : 0.1 }),
        animate(x, f.x, HOME),
        animate(y, f.y, HOME),
        animate(scale, f.scale, HOME),
        animate(rotate, f.rotate, HOME),
      ])
    } else {
      await animate(art, 0, { duration: 0.22 })
    }
    // a piece opened in the meantime has replaced this view
    if (alive.current) onClosed()
  }, [reduced, fromRail, onClosing, onClosed, info, veil, art, x, y, scale, rotate, turn])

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
    const next = !showBack
    setShowBack(next)
    if (reduced) {
      animate(frontFade, next ? 0 : 1, { duration: 0.3 })
      animate(backFade, next ? 1 : 0, { duration: 0.3 })
    } else animate(turn, next ? 180 : 0, TURN)
  }

  const onCopy = async () => {
    setCopied((await copy(piece.code)) ? 'ok' : 'fail')
  }
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(null), 2200)
    return () => clearTimeout(t)
  }, [copied])

  const face = { backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }
  const pill =
    'inline-flex h-12 items-center justify-center rounded-full px-6 text-[15px] font-medium transition-transform duration-200 active:scale-[0.97] outline-none focus-visible:ring-2 focus-visible:ring-red focus-visible:ring-offset-2 focus-visible:ring-offset-paper'

  return (
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="piece-name"
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-contain"
    >
      <motion.div aria-hidden="true" className="fixed inset-0 bg-paper" style={{ opacity: veil }} onClick={close} />

      <motion.button
        ref={closeBtn}
        type="button"
        onClick={close}
        style={{ opacity: info }}
        className={`${pill} fixed right-4 top-4 z-10 !h-11 border border-line bg-white !px-5 !text-sm md:right-8 md:top-6`}
      >
        Close
      </motion.button>

      {/* the layout covers the veil, so clicks on its empty space close the view */}
      <div
        onClick={(e) => e.target === e.currentTarget && close()}
        className="relative mx-auto grid min-h-full max-w-6xl items-center gap-x-16 gap-y-4 px-6 py-14 md:grid-cols-[1.15fr_1fr] md:py-10">
        <div className="flex flex-col items-center">
          <div ref={slot} className="relative mt-3 w-[min(82vw,44svh)] md:w-[min(44vw,70svh,540px)]" style={{ aspectRatio: ASPECT }}>
          <motion.div
            className="absolute inset-0"
            style={{ x, y, scale, rotate, opacity: art, originX: 0.5, originY: 0 }}
          >
              {piece.side && !reduced && (
                <motion.div aria-hidden="true" className="absolute inset-0" style={{ rotateY: sideTurn, opacity: sideShow, transformPerspective: 1400 }}>
                  <Garment eager src={piece.side} />
                </motion.div>
              )}
              {reduced ? (
                <>
                  <motion.div className="absolute inset-0" style={{ opacity: frontFade }}>
                    <Garment eager src={piece.front} alt={showBack ? '' : `${piece.name}, front`} />
                  </motion.div>
                  {piece.back && (
                    <motion.div className="absolute inset-0" style={{ opacity: backFade }}>
                      <Garment eager src={piece.back} alt={showBack ? `${piece.name}, back` : ''} />
                    </motion.div>
                  )}
                </>
              ) : (
                <motion.div className="absolute inset-0" style={{ rotateY: frontTurn, opacity: frontShow, transformPerspective: 1400 }}>
                  <motion.div className="absolute inset-0" style={{ ...face, rotateY: turn, transformPerspective: 1400 }}>
                    <Garment eager src={piece.front} alt={showBack ? '' : `${piece.name}, front`} />
                  </motion.div>
                  {piece.back && <BackFace turn={turn} face={face} piece={piece} showBack={showBack} />}
                </motion.div>
              )}
          </motion.div>
          </div>

          {piece.back && (
            <motion.button
              type="button"
              onClick={flip}
              style={{ opacity: info }}
              className={`${pill} !h-11 gap-2 border border-line bg-white !text-sm`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.500 6.2L3 16M3 21v-5h5" />
              </svg>
              {showBack ? 'See the front' : 'See the back'}
            </motion.button>
          )}
        </div>

        <motion.div style={{ opacity: info }} className="mx-auto w-full max-w-md md:mx-0">
          <p className="font-mono text-xs tracking-[0.16em] text-muted">{piece.code} · one of one</p>
          <h2 id="piece-name" className="mt-2 text-balance text-4xl font-medium leading-[1.02] tracking-tight md:text-5xl">
            {piece.name}
          </h2>
          <p className="mt-4 text-3xl font-medium text-red">₹{piece.price.toLocaleString('en-IN')}</p>
          <dl className="mt-6 grid grid-cols-2 border-y border-line">
            <div className="py-3">
              <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Size</dt>
              <dd className="mt-1 text-lg">{piece.size}</dd>
            </div>
            <div className="border-l border-line py-3 pl-5">
              <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Condition</dt>
              <dd className="mt-1 text-lg">{piece.condition}</dd>
            </div>
          </dl>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="https://ig.me/m/noname.thrift04"
              target="_blank"
              rel="noopener noreferrer"
              className={`${pill} grow bg-ink text-white`}
            >
              DM to order
            </a>
            <button type="button" onClick={onCopy} className={`${pill} min-w-36 border border-ink/20 bg-white`}>
              {copied === 'ok' ? 'Code copied' : copied === 'fail' ? piece.code : 'Copy code'}
            </button>
          </div>
          <p className="mt-4 text-sm text-muted" aria-live="polite">
            {copied === 'ok'
              ? `Now paste ${piece.code} into the DM so we know which one you want.`
              : 'Copy the code, open the DM, paste it in. That is the whole checkout.'}
          </p>
          <p className="mt-5 flex items-center gap-2 text-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-red" /> Free pan-India shipping
          </p>
        </motion.div>
      </div>
    </div>
  )
}

function BackFace({ turn, face, piece, showBack }) {
  const rotateY = useMotionValue(turn.get() - 180)
  useEffect(() => turn.on('change', (v) => rotateY.set(v - 180)), [turn, rotateY])
  return (
    <motion.div className="absolute inset-0" style={{ ...face, rotateY, transformPerspective: 1400 }}>
      <Garment eager src={piece.back} alt={showBack ? `${piece.name}, back` : ''} />
    </motion.div>
  )
}
