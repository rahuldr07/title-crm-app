import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import { useUi } from '@/shared/ui/UiProvider'
import { HANDLED } from '@/shared/lib/kanban'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useClients } from '@/domain/company/clients'
import { usd } from '@/domain/clients/clients.map'
import { bookRefusal, unreadNote, useBook } from '@/domain/clients/clientBook'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { useLeadWrites } from '@/domain/leads/useLeadsServer'
import type { LeadStatus } from '@/domain/leads/leads.api'
import { STATUS_LABEL, boardStep, contactName, idleText, isClosed, ownerName } from '@/domain/leads/leads.map'
import { ClientsList } from './ClientsList'
import { serverClientRows } from './clientRows'
import type { LeadMoves, LeadRow } from './LeadsView'
import { LoseModal, WinModal } from './detail/ServerLeadDetail'
import { LeadImport } from './ServerLeadImport'
import { ServerProspectForm } from './ServerProspectForm'

export function ServerClients() {
  const navigate = useGo()
  const book = useLeadBook()
  const clientBook = useBook()
  const clients = useClients()
  const { account } = useSession()
  const staff = useStaff()
  const { openModal, closeModal, toast } = useUi()
  const { editClient } = useClientEditor()
  const writes = useLeadWrites()
  const leads = book.server ? book.leads : []
  const refused = leadRefusal(book, 'Adding or importing prospects')
  const me = account ? { id: account.account_id, name: account.name } : null
  const warn = book.settings?.stale_warn_days
  const owner = (id: string | null) => ownerName(id, staff, me)

  const stages = Object.entries(STATUS_LABEL).map(([k, v]) => [k, v[0]] as const)
  const board: LeadRow[] = leads.map((l) => ({
    id: l.id,
    company: l.company_name,
    stage: l.status,
    contact: l.main_contact ? contactName(l.main_contact) : '—',
    owner: owner(l.owner_id),
    next: isClosed(l.status) || l.status === 'not_now' ? null : l.needs_follow_up ? 'Follow up now' : warn ? `Follow up in ${Math.max(0, warn - l.days_idle)}d` : null,
    idle: idleText(l.days_idle),
    tone: l.staleness === 'ok' ? undefined : l.staleness,
    flag: l.flagged ? 'Flagged' : l.needs_follow_up ? 'Follow up' : null,
    deal: l.expected_value ? usd(l.expected_value) : null,
    value: l.expected_value ?? null,
    search: `${l.company_name} ${l.location_note ?? ''} ${l.main_contact ? `${contactName(l.main_contact)} ${l.main_contact.email ?? ''}` : ''}`,
    onOpen: () => navigate({ to: '/clients/prospects/$leadId', params: { leadId: l.id } }),
  }))
  const stepOf = (r: LeadRow, to: string) => {
    const lead = leads.find((l) => l.id === r.id)
    if (!lead) return { lead, step: { refused: 'That prospect is no longer on the server. Reload to try again.' } }
    return { lead, step: boardStep(lead.status, to as LeadStatus, { change: leadRefusal(book, 'Changing this prospect'), win: leadRefusal(book, 'Making a client', 'clients') }) }
  }
  const done = (m: string | null, rec: string) => {
    closeModal()
    if (m) toast({ title: m, rec })
  }
  const moves: LeadMoves = {
    canMove: (r, to) => {
      const { step } = stepOf(r, to)
      return 'refused' in step ? step.refused : null
    },
    onMove: async (r, to) => {
      const { lead, step } = stepOf(r, to)
      if ('refused' in step || !lead) return 'refused' in step ? step.refused : null
      if ('open' in step) {
        const onClose = (m: string | null) => done(m, lead.company_name)
        openModal(step.open === 'win' ? { title: `Make ${lead.company_name} a client`, body: <WinModal lead={lead} onClose={onClose} /> } : { title: `Mark ${lead.company_name} lost`, body: <LoseModal lead={lead} onClose={onClose} /> })
        return HANDLED
      }
      const { from } = step
      const out = await writes.change(lead.id, { status: step.change })
      if (out.error) return out.error
      return { undo: async () => (await writes.change(lead.id, { status: from })).error }
    },
  }
  const unread = unreadNote(['clients', 'products'], clientBook.unread)

  return (
    <ClientsList
      source={{
        rows: serverClientRows(clients, leads, owner),
        board: book.caps.view ? { rows: board, stages, moves, priced: book.caps.priced } : null,
        priced: book.caps.priced,
        adding: { refused, form: (p) => <ServerProspectForm {...p} /> },
        more: [
          { label: 'Add a client directly', refused: bookRefusal('manageClients', 'clients.manage', 'Changing a client'), onSelect: () => editClient() },
          {
            label: 'Import prospects from a CSV file',
            refused,
            onSelect: () =>
              openModal({
                title: 'Import prospects',
                body: (
                  <LeadImport
                    onCancel={closeModal}
                    onDone={(m) => {
                      closeModal()
                      toast({ title: m, rec: 'Prospect import' })
                    }}
                  />
                ),
              }),
          },
        ],
        above: (
          <>
            {book.server && book.unread.includes('leads') ? (
              <Banner tone="danger" title="The prospects could not be read from the server">
                Reload to try again. Changes are off until they load.
              </Banner>
            ) : null}
            {unread ? <Note bottom={12}>{unread}</Note> : null}
          </>
        ),
      }}
    />
  )
}
