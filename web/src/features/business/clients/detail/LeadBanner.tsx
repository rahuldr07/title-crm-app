import { Btn } from '@/shared/ui/Button'
import type { Lead } from '@/data/types'
import { Banner } from '@/shared/ui/Banner'

export function LeadBanner({
  lead,
  age,
  stale,
  onClient,
}: {
  lead: Lead
  age: number
  stale: boolean
  onClient: () => void
}) {
  return lead.st === 'won' ? (
    <Banner tone="success" title={<>Won</>} action={<><Btn size="sm" onClick={onClient}>
          {lead.client ? 'Open client' : 'Create client'}
        </Btn></>}>{lead.client
          ? lead.client === lead.co ? `${lead.co} is now a client.` : `${lead.co} is now the client ${lead.client}.`
          : 'Make them a client.'}</Banner>
  ) : lead.st === 'lost' ? (
    <Banner tone="danger" title={<>Lost</>}>{lead.lost ? `Why: ${lead.lost.replace(/[^.!?]$/, '$&.')}` : 'No reason was recorded.'} Reopen it by changing the status.</Banner>
  ) : stale ? (
    <Banner tone="warning" title={`No contact for ${age} days`}>Add a note to restart the clock.</Banner>
  ) : null
}
