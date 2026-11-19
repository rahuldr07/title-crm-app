import { useGo } from '@/shared/hooks/useGo'
import { LSTATUS } from '@/data/budget'
import { money } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { whoName } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { isStale, leadAge, nextFollowUp, staleness, useLeads } from '@/domain/leads/leads'
import { loseLead, moveLeadOnBoard } from '@/domain/leads/leadWrites'
import type { Lead } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import { HANDLED } from '@/shared/lib/kanban'
import { ClientsList } from './ClientsList'
import { clientRows } from './clientRows'
import type { LeadRow } from './LeadsView'
import { ProspectForm } from './ProspectForm'
import { loseSpec } from './lostReason'
import { agoText } from './leadAgo'

const STAGES = Object.entries(LSTATUS).map(([k, v]) => [k, v[0]] as const)

export function SeedClients() {
  const navigate = useGo()
  const leads = useLeads()
  const clients = useClients()
  const { can, me } = useSession()
  const ask = useConfirm()
  const { toast } = useUi()
  const { editClient } = useClientEditor()

  const moveTo = (r: LeadRow, to: string) => {
    if (to !== 'lost') return moveLeadOnBoard(me, r.id, to as Lead['st'])
    ask(loseSpec(r.company, (why) => loseLead(me, r.id, why), (why) => toast({ title: `${r.company} moved to Lost`, rec: r.company, text: why })))
    return HANDLED
  }

  const board: LeadRow[] = leads.map((l) => {
    const main = l.contacts.find((c) => c.main) ?? l.contacts[0]
    const tone = staleness(l)
    return {
      id: l.id,
      company: l.co,
      stage: l.st,
      contact: main?.n && main.n !== '—' ? main.n : main?.e ? 'No name yet' : '—',
      owner: whoName(l.own),
      next: nextFollowUp(l),
      idle: agoText(leadAge(l)),
      tone: tone === 'ok' ? undefined : tone,
      flag: l.flag ? 'Flagged' : isStale(l) ? 'Gone quiet' : null,
      deal: l.deal ? money(l.deal) : null,
      value: l.deal ? l.deal.toFixed(2) : null,
      search: `${l.co} ${l.loc} ${l.contacts.map((c) => `${c.n} ${c.e}`).join(' ')}`,
      onOpen: () => navigate({ to: '/clients/prospects/$leadId', params: { leadId: l.id } }),
    }
  })

  return (
    <ClientsList
      source={{
        rows: clientRows(clients, leads, now()),
        board: { rows: board, stages: STAGES, moves: { onMove: moveTo }, priced: can('pricing') && leads.some((l) => !!l.deal) },
        priced: can('pricing'),
        adding: { refused: null, form: (p) => <ProspectForm {...p} /> },
        more: [{ label: 'Add a client directly', onSelect: () => editClient() }],
      }}
    />
  )
}
