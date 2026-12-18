import { useEffect, useRef } from 'react'

const IG = 'https://www.instagram.com/noname.thrift04/'
const DM = 'https://ig.me/m/noname.thrift04'

const STEPS = ['Find your piece', 'Add to cart', 'Pay online']

const label = 'type-label text-paper-muted'
const link =
  'flex min-h-11 w-fit items-center text-left md:min-h-0 text-[15px] text-paper outline-none transition-colors hover:text-red focus-visible:ring-2 focus-visible:ring-red'

// buttons rather than #anchors: an anchor would add a history entry, and Back belongs to the product page
function scrollToY(el) {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  if (el) el.scrollIntoView({ behavior })
  else window.scrollTo({ top: 0, behavior })
}

export function Footer() {
  // Past the end of the page, behind Safari's toolbar, the browser paints the page colour, which
  // left a pale strip under this footer. While the footer is in view, the page colour is its ink.
  // Newer iOS takes that colour from the body; #root keeps the rest of the page paper.
  const ref = useRef(null)
  useEffect(() => {
    const paint = (c) => [document.documentElement, document.body].forEach((el) => (el.style.backgroundColor = c))
    const seen = new IntersectionObserver(([e]) => paint(e.isIntersecting ? 'var(--color-ink)' : ''))
    seen.observe(ref.current)
    return () => {
      seen.disconnect()
      paint('')
    }
  }, [])
  return (
    <footer ref={ref} className="bg-ink px-5 pb-6 pt-16 text-paper md:px-10 md:pt-24">
      <div className="grid gap-12 md:grid-cols-2 md:gap-x-8 lg:grid-cols-4">
        <div className="md:col-span-2">
          <p className={label}>One of one. Once it's gone, it's gone.</p>
          <h2 className="mt-3 font-display text-5xl font-extrabold uppercase leading-[0.88] md:text-7xl lg:text-6xl xl:text-7xl">
            Don't miss
            <span className="block text-red">the next one.</span>
          </h2>
          <a
            href={IG}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-7 inline-flex h-12 items-center gap-2 bg-red px-6 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink outline-none transition-transform duration-200 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-paper"
          >
            Follow on Instagram <span aria-hidden="true">→</span>
          </a>
        </div>

        <div>
          <p className={label}>How to order</p>
          <ol className="mt-4 grid gap-3">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-baseline gap-4">
                <span className="text-xs text-red">0{i + 1}</span>
                <span className="font-display text-2xl font-bold uppercase leading-none">{s}</span>
              </li>
            ))}
          </ol>
        </div>

        <nav aria-label="Footer">
          <p className={label}>Go to</p>
          <div className="mt-2 grid grid-flow-col grid-cols-2 grid-rows-2 gap-x-4 md:mt-4 md:grid-flow-row md:grid-cols-1 md:grid-rows-none md:gap-3">
            <button type="button" className={link} onClick={() => scrollToY()}>The rail</button>
            <button type="button" className={link} onClick={() => scrollToY(document.getElementById('the-rest'))}>The rest</button>
            <a className={link} href={DM} target="_blank" rel="noopener noreferrer">DM us</a>
            <a className={link} href="/admin.html">Vault</a>
          </div>
        </nav>
      </div>

      {/* The badge carries the shop's name, so the big line says something else. Their widths are
          1000 : 163, the box and the letter height of that line, so the two are always one height. */}
      <div className="mt-16 flex flex-col-reverse items-start gap-6 md:mt-24 md:flex-row md:items-end md:justify-between">
        {/* SVG text, so the line spans its width at any screen size */}
        <svg viewBox="0 0 1000 168" className="block w-4/5 md:w-[calc(50%-1rem)]" role="img" aria-label="Name it yours">
          <text x="0" y="163" textLength="1000" lengthAdjust="spacingAndGlyphs" className="fill-paper font-display" fontSize="215" fontWeight="900">
            NAME IT <tspan className="fill-red">YOURS.</tspan>
          </text>
        </svg>
        <img src="/brand/badge.svg" alt="No Name Thrift" width="256" height="256" loading="lazy" className="aspect-square h-auto w-[13.04%] shrink-0 md:mb-[3px] md:w-[calc(8.15%-0.163rem)]" />
      </div>

      <nav aria-label="Policies" className={`mt-10 flex flex-wrap gap-x-5 ${label}`}>
        {['Terms', 'Privacy', 'Refunds', 'Shipping', 'Contact'].map((t) => (
          <a key={t} href={`/${t.toLowerCase()}`} className="flex min-h-11 items-center outline-none hover:text-paper focus-visible:ring-2 focus-visible:ring-red md:min-h-0">
            {t}
          </a>
        ))}
      </nav>

      <div className={`mt-6 flex flex-col gap-2 md:flex-row md:justify-between ${label}`}>
        <span>© {new Date().getFullYear()} No Name Thrift</span>
        <span>Free pan-India shipping</span>
        <button type="button" className="flex min-h-11 w-fit items-center uppercase outline-none md:min-h-0 hover:text-paper focus-visible:ring-2 focus-visible:ring-red" onClick={() => scrollToY()}>
          Back to top ↑
        </button>
      </div>
    </footer>
  )
}
