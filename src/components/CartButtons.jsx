import { useSyncExternalStore } from 'react'
import { addToCart, cartText, onCartChange, openCart, parseCart } from '../cart.js'

const useCart = () => parseCart(useSyncExternalStore(onCartChange, cartText))

// in the header of the shop
export function CartLink() {
  const n = useCart().length
  return (
    <button
      type="button"
      onClick={openCart}
      aria-haspopup="dialog"
      className="relative inline-flex h-9 items-center gap-1.5 border border-ink bg-white px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink outline-none transition duration-200 before:absolute before:-inset-1 hover:bg-ink hover:text-paper focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.96] md:h-11 md:px-4 md:text-[13px]"
    >
      Cart{n > 0 && <span className="bg-red px-1.5 text-ink">{n}</span>}
    </button>
  )
}

// beside the price on each card in the grid
export function CardCart({ piece }) {
  const inCart = useCart().includes(piece.code)
  const cls = 'relative flex h-8 items-center whitespace-nowrap border border-ink px-2.5 text-xs font-medium outline-none transition duration-200 before:absolute before:-inset-1.5 focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 active:scale-[0.96]'
  if (piece.sold) {
    return (
      <button type="button" disabled aria-label={`${piece.name} is sold`} className={`${cls} cursor-not-allowed !border-ink/15 bg-ink/10 text-ink/40 active:!scale-100`}>
        Add to cart
      </button>
    )
  }
  return inCart ? (
    <button type="button" onClick={openCart} aria-label={`View cart, ${piece.name} is in it`} className={`${cls} bg-ink text-paper`}>
      View cart
    </button>
  ) : (
    <button type="button" onClick={() => addToCart(piece.code)} aria-label={`Add ${piece.name} to cart`} className={`${cls} bg-white text-ink hover:bg-ink hover:text-paper`}>
      Add to cart
    </button>
  )
}

// on a product page
export function AddToCart({ piece, btn }) {
  const inCart = useCart().includes(piece.code)
  return (
    <div className="mt-6 grid gap-3">
      <button type="button" onClick={() => { addToCart(piece.code); openCart() }} className={`${btn} bg-red text-ink`}>
        Buy now
      </button>
      {inCart ? (
        <button type="button" onClick={openCart} className={`${btn} border border-ink bg-ink text-paper`}>
          View cart
        </button>
      ) : (
        <button type="button" onClick={() => addToCart(piece.code)} className={`${btn} border border-ink bg-white text-ink`}>
          Add to cart
        </button>
      )}
      <p className="text-sm text-muted" aria-live="polite">
        {inCart ? "It's in your cart. It isn't held for you until you pay." : 'Free pan-India shipping.'}
      </p>
    </div>
  )
}
