// one column on a phone; on a laptop each screen takes the width that suits it
const WIDTHS = { sm: 'md:max-w-xl', md: 'md:max-w-3xl', lg: 'md:max-w-6xl' }

export function Screen({ title, back, onBack, right, width = 'sm', children, footer }) {
  return (
    <div className={`mx-auto flex min-h-dvh max-w-md flex-col bg-white md:border-x md:border-neutral-200 ${WIDTHS[width]}`}>
      <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b border-neutral-200 bg-white px-2">
        {back ? (
          <a href={back} onClick={onBack} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-lg text-2xl hover:bg-neutral-100">←</a>
        ) : <span className="w-2" />}
        <h1 className="flex-1 text-base font-medium">{title}</h1>
        {right && <span className="pr-2 text-sm text-neutral-500">{right}</span>}
      </header>
      {/* a long name or address with no spaces breaks rather than pushing off the screen */}
      <main className="flex flex-1 flex-col gap-3 p-4 wrap-anywhere md:gap-4 md:p-6 [&_button]:wrap-normal">{children}</main>
      {footer && <footer className="sticky bottom-0 border-t border-neutral-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:flex md:justify-end md:px-6 md:[&>button]:w-64">{footer}</footer>}
    </div>
  )
}

export function Button({ quiet, className = '', ...p }) {
  return (
    <button
      type="button"
      className={`h-12 w-full rounded-lg text-sm font-medium disabled:opacity-40 ${quiet ? 'border border-neutral-300 bg-white' : 'bg-neutral-900 text-white'} ${className}`}
      {...p}
    />
  )
}

export const Problem = ({ children }) =>
  children ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{children}</p> : null

export function Tabs({ items, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map(([id, label]) => (
        <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={id === value}
          className="h-11 min-w-11 rounded-lg bg-neutral-100 px-3 text-sm capitalize aria-pressed:bg-neutral-900 aria-pressed:text-white">
          {label}
        </button>
      ))}
    </div>
  )
}

// shop paths like "media/…" and "pieces/…" are relative to the site root
export const src = (path) => (path ? `/${path}` : null)
