import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { PRODUCTS } from '@/data/catalog'
import type { Client } from '@/data/types'
import { useClock, useSla } from '@/domain/assignment/turnaround'
import { ClientPrefixes } from './ClientPrefixes'
import { ClientPrices } from './ClientPrices'
import { ClientRates } from './ClientRates'

const CLOCK_RUN: Record<string, string> = { '247': 'all day, every day, weekends too', biz: 'in business hours only' }

export function ClientTerms({ client: c, prefixes, rates }: { client: Client; prefixes: string[]; rates: boolean }) {
  const go = useGo()
  const clock = useClock()
  const theirs = useSla().filter((s) => s.cl === c.n)
  const openSla = () => go({ to: '/settings/$section', params: { section: 'turnaround' }, search: { sub: 'Client promise' } })
  return (
    <div className="grid min-w-0 gap-(--stack)">
      {rates && c.id ? <ClientRates clientId={c.id} clientName={c.n} /> : rates ? null : <ClientPrices client={c} />}
      <div className="grid min-w-0 items-stretch gap-(--stack) min-[1081px]:grid-cols-2">
        <Card>
          <CardHead
            title="Promised turnaround"
            actions={
              <Btn size="sm" variant="outline" onClick={openSla}>
                Edit
              </Btn>
            }
          />
          <CardBody>
          {theirs.length ? (
            <KeyValues
              rows={[
                ...theirs.map((s) => [PRODUCTS.find((p) => p.id === s.pr)?.n ?? s.pr, <span className="tabular-nums">{s.h} h</span>] as [ReactNode, ReactNode]),
                ...(theirs.length < PRODUCTS.length ? [['All other products', <span className="tabular-nums">24 h, the company promise</span>] as [ReactNode, ReactNode]] : []),
              ]}
            />
          ) : (
            <p className="tf-muted">No turnaround of its own. Orders for {c.n} take the 24 h company promise.</p>
          )}
          <Note top={12}>The clock runs {CLOCK_RUN[clock.run] ?? clock.run}, in ET.</Note>
          </CardBody>
        </Card>
        <ClientPrefixes client={c} prefixes={prefixes} />
      </div>
    </div>
  )
}
