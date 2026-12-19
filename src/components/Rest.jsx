import { useLayoutEffect, useRef, useState } from 'react'
import { CardCart } from './CartButtons.jsx'
import { Garment } from './Garment.jsx'

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
const TILTS = [-3.8, 2.8, -2.2, 4, 2.4, -3.2, 3.4, -2.6]
// tied to the piece, not its place in the grid, so filtering doesn't re-tilt anything
export const tiltFor = (code) => TILTS[(Number(code.replace(/\D/g, '')) * 3) % TILTS.length]

// Everything for sale that isn't on the rail: a grid, with the pieces sitting a bit crooked.
export function Rest({ pieces, hiddenCodes, onOpen, geometry }) {
  const root = useRef(null)
  const openedByKey = useRef(false)
  const [filter, setFilter] = useState(null)

  // Where a garment sits on screen, for the detail view to travel from/to.
  useLayoutEffect(() => {
    geometry.current = (code, home = false) => {
      const btn = root.current?.querySelector(`[data-rest="${code}"]`)
      if (!btn || btn.closest('li').hidden) return null
      const box = btn.querySelector('[data-box]').getBoundingClientRect()
      const art = btn.querySelector('[data-art]')
      // on the way in, include however far the hover lift has got; on the way home, land at rest
      const m = new DOMMatrix(home ? undefined : getComputedStyle(art).transform)
      const s = home ? 1 : Math.hypot(m.a, m.b)
      return {
        left: box.left + (box.width * (1 - s)) / 2 + m.e,
        top: box.top + m.f,
        width: box.width * s,
        height: box.height * s,
        rotate: home ? tiltFor(code) : (Math.atan2(m.b, m.a) * 180) / Math.PI,
        side: false,
        pose: null,
        focus: () => openedByKey.current && btn.focus({ preventScroll: true }),
      }
    }
  }, [geometry])

  if (!pieces.length) return null
  const sizes = SIZES.filter((s) => pieces.some((p) => p.size === s))
  return (
    <section ref={root} id="the-rest" aria-labelledby="rest-title" className="px-5 py-14 md:px-10 md:py-20">
      <div>
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="rest-title" className="font-display text-5xl font-extrabold uppercase leading-[0.88] md:text-7xl">
              The rest<span className="text-red">.</span>
            </h2>
          </div>
          <div role="group" aria-label="Filter by size" className="flex flex-wrap gap-2">
            {[null, ...sizes].map((s) => (
              <button
                key={s ?? 'all'}
                type="button"
                aria-pressed={filter === s}
                onClick={() => setFilter(s)}
                className="h-11 min-w-11 border border-ink bg-white px-4 text-xs font-semibold uppercase tracking-[0.08em] outline-none transition-colors hover:bg-paper focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
              >
                {s ?? 'All'}
              </button>
            ))}
          </div>
        </div>

        <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-8 md:gap-y-14 lg:grid-cols-4">
          {/* filtered-out pieces are only hidden: removing them would reload their photos on the way back */}
          {pieces.map((p) => (
            <li key={p.code} hidden={filter != null && p.size !== filter} className="flex flex-col">
              <button
                type="button"
                data-rest={p.code}
                aria-haspopup="dialog"
                aria-label={`${p.name}, ${p.sold ? 'sold' : `₹${p.price}`}, size ${p.size}. Open`}
                onClick={(e) => {
                  openedByKey.current = e.detail === 0
                  onOpen(p)
                }}
                className="group block w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-4 focus-visible:ring-offset-paper"
              >
                <span data-box className="relative mx-auto block aspect-[9/10] w-3/4">
                  {p.sold && <span className="absolute right-0 top-1 z-10 bg-red px-2 py-1 type-label text-ink">Sold</span>}
                  <span
                    data-art
                    style={{ '--tilt': `${tiltFor(p.code)}deg`, opacity: hiddenCodes.includes(p.code) ? 0 : 1 }}
                    className="absolute inset-0 block origin-top [transform:rotate(var(--tilt))] [filter:drop-shadow(0_3px_6px_rgb(10_10_10/.16))] transition-transform duration-300 ease-out motion-reduce:transition-none [@media(hover:hover)]:group-hover:[transform:translateY(-8px)_rotate(0deg)_scale(1.04)]"
                  >
                    <Garment src={p.front} eager />
                  </span>
                </span>
                <span className="mt-3 block font-display text-lg font-extrabold uppercase leading-none md:text-xl">{p.name}</span>
              </button>
              {/* pinned to the bottom, so a row's buttons line up whether a name takes one line or two */}
              <div className="mt-auto grid grid-cols-[1fr_auto] items-center gap-x-1 pt-0.5">
                <span className={`font-display text-xl font-extrabold leading-none md:row-span-2 md:text-3xl ${p.sold ? 'line-through' : 'text-red'}`}>
                  ₹{p.price.toLocaleString('en-IN')}
                </span>
                <span className="justify-self-end type-meta !leading-tight">Size {p.size}</span>
                <div className="col-span-2 mt-1 justify-self-end md:col-span-1 md:col-start-2 md:mt-0.5">
                  <CardCart piece={p} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
