import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { Button, Problem, Screen } from './ui.jsx'

const BADGE = {
  paid: ['Paid', 'bg-green-50 text-green-800'],
  pending: ['Not confirmed', 'bg-neutral-100 text-neutral-600'],
  refund: ['Refund in PhonePe', 'bg-red-50 text-red-800'],
}

export function Orders() {
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setOrders(await api.orders())
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const ship = async (o) => {
    if (!confirm(`Mark ${o.items.map((i) => i.code).join(', ')} as shipped?`)) return
    try {
      await api.shipped(o.id)
      await load()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <Screen title="Orders" back="#/" width="md">
      <Problem>{error}</Problem>
      {!orders && !error && <p className="text-sm text-neutral-500">Loading…</p>}
      {orders?.length === 0 && <p className="py-6 text-center text-sm text-neutral-500">No orders yet.</p>}
      {orders?.map((o) => (
        <article key={o.id} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-3 text-sm">
          <p className="flex items-center justify-between gap-3">
            <span className="font-medium">₹{o.amount.toLocaleString('en-IN')} · {o.items.length} {o.items.length === 1 ? 'piece' : 'pieces'}</span>
            <span className={`flex-none rounded-md px-2 py-1 text-xs ${BADGE[o.status]?.[1]}`}>{BADGE[o.status]?.[0]}</span>
          </p>
          <ul>{o.items.map((i) => <li key={i.code}>{i.code} · {i.name || 'Untitled'}</li>)}</ul>
          <p className="whitespace-pre-line text-neutral-700">
            {o.name} · <a className="underline" href={`https://wa.me/91${o.phone}`} target="_blank" rel="noopener noreferrer">{o.phone}</a>
            {`\n${o.address}\n${o.pincode}`}
          </p>
          <p className="break-all text-xs text-neutral-500">
            {new Date(o.created).toLocaleString('en-IN')} · {o.id}{o.txn && ` · ${o.txn}`}
          </p>
          {o.status === 'paid' && (o.shipped_at
            ? <p className="text-xs text-neutral-500">Shipped {new Date(o.shipped_at).toLocaleDateString('en-IN')}</p>
            : <Button quiet onClick={() => ship(o)}>Mark shipped</Button>)}
        </article>
      ))}
    </Screen>
  )
}
