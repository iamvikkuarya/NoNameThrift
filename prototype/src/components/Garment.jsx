import { useLayoutEffect, useRef, useState } from 'react'
import { motion, useMotionValue, useTransform } from 'motion/react'

// Every cutout is exported on the same 900x1000 canvas, collar at the same spot,
// so one hook fits all of them and front/back line up when a piece turns round.
export const ASPECT = 0.9
// Where the inside of the hook's curve rests on the rail, as a fraction of the height.
export const HOOK_Y = 0.002

// Photos that have loaded once. A later Garment with the same photo (the detail view)
// starts visible, so there is no blank frame while it takes over from the rail.
const loaded = new Set()

// Thin steel wire. On the rail (`onRod`) the loop's free end dives behind the rod.
const LOOP = 'M450 112 V76 C450 60 476 54 476 24 C476 6 464 -6 450 -6'
const curl = (t) => LOOP + ` C${436 + t} -6 ${424 + 3 * t} ${6 - 7 * t} 424 ${24 - 17 * t}`
// `rod` (a motion value, 0..1) morphs between the free hook and the one on the rail
export function Hook({ onRod = false, rod, show = true }) {
  const still = useMotionValue(onRod ? 1 : 0)
  const d = useTransform(rod ?? still, curl)
  return (
    <svg
      viewBox="0 0 900 1000"
      className={`absolute inset-0 h-full w-full overflow-visible transition-opacity duration-500 ${show ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
    >
      <motion.path d={d} stroke="#888888" strokeWidth="5" />
      <motion.path d={d} stroke="#d6d6d6" strokeWidth="1.6" transform="translate(-.7 -.7)" />
    </svg>
  )
}

// `sync`: paint the photo in the same frame it is shown. Without it, Safari decodes a photo
// that was hidden in the background first, and it blinks in a moment late.
export function Garment({ src, alt = '', eager = false, sync = false, hook = true, onReady }) {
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
        decoding={sync ? 'sync' : 'async'}
        loading={eager ? 'eager' : 'lazy'}
        onLoad={done}
        className="absolute inset-0 h-full w-full"
      />
    </div>
  )
}
