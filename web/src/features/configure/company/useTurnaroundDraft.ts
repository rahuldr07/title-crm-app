import { useState } from 'react'
import { ASSIGN_STAGES } from '@/data/org'
import { budgetOK } from '@/domain/assignment/sla'
import { setBuffer, setShare, setSlaHours, useBudget, useSla } from '@/domain/assignment/turnaround'
import { useSession } from '@/domain/auth/SessionProvider'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { pctToShares } from '@/domain/sla/sla.map'
import { slaRefusal, useSlaBook } from '@/domain/sla/slaBook'
import { useSlaWrites } from '@/domain/sla/useSlaServer'
import type { DraftHandle } from '@/shared/hooks/useDraft'
import { useUi } from '@/shared/ui/UiProvider'

type Shares = Record<string, number>

interface Held {
  hours: Record<string, string>
  shares: Record<string, Shares>
  buffer?: string
}

type Step = [write: () => string | null | Promise<string | null>, done: (h: Held) => Held]

const without = <V,>(all: Record<string, V>, key: string): Record<string, V> => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key))

const ruleKey = (rule: { cl: string; pr: string }): string => `${rule.cl}|${rule.pr}`

export function useTurnaroundDraft() {
  const { me } = useSession()
  const { toast } = useUi()
  const sla = useSla()
  const budget = useBudget()
  const book = useBook()
  const slaBook = useSlaBook()
  const bookWrites = useBookWrites()
  const slaWrites = useSlaWrites()
  const [held, setHeld] = useState<Held>({ hours: {}, shares: {} })
  const [fault, setFault] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const live = slaBook.server && slaBook.settings !== null

  const savedShares = (pr: string): Shares => (pr === 'base' ? budget.base : (budget.over.find((o) => o.pr === pr)?.shares ?? budget.base))
  const hours = Object.entries(held.hours).filter(([key, typed]) => String(sla.find((r) => ruleKey(r) === key)?.h ?? typed.trim()) !== typed.trim())
  const shares = Object.entries(held.shares).filter(([pr, sh]) => ASSIGN_STAGES.some((st) => (sh[st] ?? 0) !== (savedShares(pr)[st] ?? 0)))
  const buffer = held.buffer !== undefined && parseFloat(held.buffer) !== budget.buffer ? held.buffer : undefined

  const writeHours = (key: string, typed: string) => {
    const i = sla.findIndex((r) => ruleKey(r) === key)
    if (!book.server) return setSlaHours(me, i, typed)
    const denied = bookRefusal('manageWorkflow', 'settings.workflow.manage', 'Changing turnaround and SLA settings')
    const id = sla[i]?.id
    if (!id) return denied ?? 'That rule is not on the server, so it cannot be changed here.'
    const h = parseInt(typed, 10)
    if (!(h >= 1 && h <= 720)) return 'A promise is between 1 and 720 hours.'
    return denied ?? bookWrites.setRuleHours(id, h)
  }

  const writeShares = (pr: string, sh: Shares) => {
    if (!live) return ASSIGN_STAGES.reduce<string | null>((refused, st) => refused ?? (sh[st] === savedShares(pr)[st] ? null : setShare(me, pr, st, String(sh[st] ?? 0))), null)
    if (!budgetOK(sh)) return 'The server only saves a split that adds up to 100%.'
    const denied = slaRefusal('manage', 'settings.workflow.manage', 'Changing stage budgets')
    if (denied) return denied
    if (pr === 'base') return slaWrites.change({ shares: pctToShares(sh) })
    const productId = book.products.find((p) => p.code === pr)?.id
    return productId ? slaWrites.saveSplit(productId, pctToShares(sh)) : 'That product is not on the server.'
  }

  const writeBuffer = (typed: string) => {
    if (!live) return setBuffer(me, typed)
    const n = parseFloat(typed)
    if (!Number.isFinite(n) || n < 0 || n > 50) return 'The buffer is a number from 0 to 50.'
    return slaRefusal('manage', 'settings.workflow.manage', 'Changing stage budgets') ?? slaWrites.change({ buffer_bps: Math.round(n * 100) })
  }

  const run = async () => {
    const steps: Step[] = [
      ...hours.map(([key, typed]): Step => [() => writeHours(key, typed), (h) => ({ ...h, hours: without(h.hours, key) })]),
      ...shares.map(([pr, sh]): Step => [() => writeShares(pr, sh), (h) => ({ ...h, shares: without(h.shares, pr) })]),
      ...(buffer === undefined ? [] : [[() => writeBuffer(buffer), ({ buffer: _gone, ...h }) => h] satisfies Step]),
    ]
    setSaving(true)
    let refused: string | null = null
    for (const [write, done] of steps) {
      refused = await write()
      if (refused) break
      setHeld(done)
    }
    setSaving(false)
    setFault(refused)
    if (!refused) toast({ title: 'Turnaround saved' })
  }

  const handle: DraftHandle = {
    count: hours.length + shares.length + (buffer === undefined ? 0 : 1),
    fault,
    save: () => {
      if (!saving) void run()
      return false
    },
    discard: () => {
      setHeld({ hours: {}, shares: {} })
      setFault(null)
    },
  }

  return {
    handle,
    saving,
    hoursOf: (rule: { cl: string; pr: string; h: number }): string => held.hours[ruleKey(rule)] ?? String(rule.h),
    setHours: (rule: { cl: string; pr: string }, typed: string) => setHeld((h) => ({ ...h, hours: { ...h.hours, [ruleKey(rule)]: typed } })),
    sharesOf: (pr: string): Shares => held.shares[pr] ?? savedShares(pr),
    setShare: (pr: string, stage: string, typed: string) => {
      const n = Math.max(0, Math.min(100, parseFloat(typed)))
      if (Number.isFinite(n)) setHeld((h) => ({ ...h, shares: { ...h.shares, [pr]: { ...(h.shares[pr] ?? savedShares(pr)), [stage]: n } } }))
    },
    bufferOf: (): string => held.buffer ?? String(budget.buffer),
    setBuffer: (typed: string) => setHeld((h) => ({ ...h, buffer: typed })),
  }
}

export type TurnaroundDraft = ReturnType<typeof useTurnaroundDraft>
