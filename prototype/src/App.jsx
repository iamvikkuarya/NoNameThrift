import { useCallback, useRef, useState } from 'react'
import { Rail } from './components/Rail.jsx'
import { Detail } from './components/Detail.jsx'
import { pieces as all } from './data/pieces.js'

// Only the hero pieces hang on the rail; the rest of the stock gets its own design later.
const pieces = all.filter((p) => p.hero && !p.sold)

export default function App() {
  const [open, setOpen] = useState(null)
  // a closing detail stops covering the rail at once; `n` remounts it if a piece is opened meanwhile
  const [closing, setClosing] = useState(false)
  const [n, setN] = useState(0)
  const geometry = useRef(null)

  const openPiece = useCallback((piece) => {
    setClosing(false)
    setN((c) => c + 1)
    setOpen(piece)
  }, [])
  const startClosing = useCallback(() => setClosing(true), [])

  const closed = useCallback(() => {
    const code = open?.code
    setOpen(null)
    setClosing(false)
    // wait for the background to stop being inert before handing focus back
    requestAnimationFrame(() => geometry.current?.(code)?.focus())
  }, [open])

  return (
    <>
      <div inert={!!open && !closing} className="flex min-h-svh flex-col overflow-x-clip">
        <header className="flex items-center justify-between px-5 py-5 md:px-10 md:py-7 [@media(max-height:640px)]:!py-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold tracking-[0.2em] md:text-[15px]">
              NO NAME <span className="text-red">THRIFT</span>
            </span>
            <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-muted">Prototype</span>
          </div>
          <a
            href="https://www.instagram.com/noname.thrift04/"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-red focus-visible:ring-offset-2"
          >
            Instagram
          </a>
        </header>

        <main className="flex flex-1 flex-col justify-center pb-6">
          <div className="px-6 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-muted">
              Vintage · Streetwear · Everyday fits
            </p>
            <h1 className="mx-auto mt-3 max-w-3xl text-balance text-[2.6rem] font-medium leading-[0.98] tracking-[-0.035em] md:text-6xl [@media(max-height:640px)]:!mt-1.5 [@media(max-height:640px)]:!text-4xl">
              Limited pieces. <span className="text-red">No repeats.</span>
            </h1>
          </div>
          <div className="mt-4 md:mt-6 [@media(max-height:640px)]:!mt-1">
            <Rail pieces={pieces} openCode={closing ? null : open?.code} hiddenCode={open?.code} onOpen={openPiece} geometry={geometry} />
          </div>
        </main>

        <footer className="flex flex-col gap-2 border-t border-line px-5 py-4 [@media(max-height:640px)]:!py-2.5 text-xs text-muted md:flex-row md:items-center md:justify-between md:px-10">
          <span className="flex items-center gap-2 text-ink">
            <span className="h-1.5 w-1.5 rounded-full bg-red" /> Free pan-India shipping
          </span>
          <span>Pick a piece, copy its code, DM us. Once it is gone, it is gone.</span>
          <span className="font-mono">@noname.thrift04</span>
        </footer>
      </div>

      {open && <Detail key={n} piece={open} geometry={geometry} onClosing={startClosing} onClosed={closed} />}
    </>
  )
}
