import { useLayoutEffect, useRef, useState } from 'react'

// Every cutout is exported on the same 900x1000 canvas, collar at the same spot,
// so one hook fits all of them and front/back line up when a piece turns round.
export const ASPECT = 0.9
// Where the inside of the hook's curve rests on the rail, as a fraction of the height.
export const HOOK_Y = 0.002

// Photos that have loaded once. A later Garment with the same photo (the detail view)
// starts visible, so there is no blank frame while it takes over from the rail.
const loaded = new Set()

// Thin steel wire. On the rail (`onRod`) the loop's free end dives behind the rod.
const LOOP = 'M450 112 V70 C450 56 484 54 484 26 C484 5 468 -4 450 -4'
export function Hook({ onRod = false, show = true }) {
  const d = LOOP + (onRod ? ' C441 -4 432.75 -1.25 426.75 3.75' : ' C432 -4 417 7 417 25')
  return (
    <svg
      viewBox="0 0 900 1000"
      className={`absolute inset-0 h-full w-full overflow-visible transition-opacity duration-500 ${show ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
    >
      <path d={d} stroke="#8b8884" strokeWidth="5" />
      <path d={d} stroke="#d9d6d1" strokeWidth="1.6" transform="translate(-.7 -.7)" />
    </svg>
  )
}

export function Garment({ src, alt = '', eager = false, hook = true, onReady }) {
  const img = useRef(null)
  const [ready, setReady] = useState(() => loaded.has(src))
  const done = () => {
    loaded.add(src)
    setReady(true)
    onReady?.()
  }
  useLayoutEffect(() => {
    if (img.current.complete && img.current.naturalWidth > 0) done()
  }, [src]) // eslint-disable-line

  // Hook and photo appear together: nothing shows until the photo has arrived.
  return (
    <div className={`absolute inset-0 select-none transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'}`}>
      {hook && <Hook />}
      <img
        ref={img}
        src={src}
        alt={alt}
        draggable={false}
        decoding="async"
        loading={eager ? 'eager' : 'lazy'}
        onLoad={done}
        className="absolute inset-0 h-full w-full"
      />
    </div>
  )
}
