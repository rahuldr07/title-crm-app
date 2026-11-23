import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'

interface Checks {
  used: readonly string[]
  ticked: readonly string[]
}

const stored = (personId: string) => `titlecrm.orderChecks.${personId}`

const words = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function keptAll(personId: string): Record<string, Partial<Checks> | undefined> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(stored(personId)) ?? '{}')
    return raw && typeof raw === 'object' ? (raw as Record<string, Partial<Checks> | undefined>) : {}
  } catch {
    return {}
  }
}

const kept = (personId: string, orderId: string): Checks => {
  const c = keptAll(personId)[orderId]
  return { used: words(c?.used), ticked: words(c?.ticked) }
}

function keep(personId: string, orderId: string, c: Checks) {
  try {
    localStorage.setItem(stored(personId), JSON.stringify({ ...keptAll(personId), [orderId]: c }))
  } catch {
    return
  }
}

export function useOrderChecks(orderId: string): { used: ReadonlySet<string>; ticked: ReadonlySet<string>; use: (key: string) => void; tick: (key: string, on: boolean) => void } {
  const { me } = useSession()
  const at = `${me.id}:${orderId}`
  const [held, setHeld] = useState(() => ({ at, ...kept(me.id, orderId) }))
  const c = held.at === at ? held : { at, ...kept(me.id, orderId) }
  const change = (next: Checks) => {
    keep(me.id, orderId, next)
    setHeld({ at, ...next })
  }
  return {
    used: new Set(c.used),
    ticked: new Set(c.ticked),
    use: (key) => {
      if (!c.used.includes(key)) change({ used: [...c.used, key], ticked: c.ticked })
    },
    tick: (key, on) => change({ used: c.used, ticked: on ? [...new Set([...c.ticked, key])] : c.ticked.filter((k) => k !== key) }),
  }
}
