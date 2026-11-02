import { Btn } from '@/shared/ui/Button'
import type { Lead } from '@/data/types'
import { Banner } from '@/shared/ui/Banner'

export function LeadBanner({
  lead,
  age,
  stale,
  onClient,
  onToggleFlag,
}: {
  lead: Lead
  age: number
  stale: boolean
  onClient: () => void
  onToggleFlag: () => void
}) {
  return lead.st === 'won' ? (
    <Banner tone="success" title={<>Won</>} action={<><Btn size="sm" onClick={onClient}>
          {lead.client ? 'Open client' : 'Create client'}
        </Btn></>}>{lead.client
          ? `${lead.co} is the client ${lead.client}.`
          : 'Make them a client — the form starts with the company, its main contact and the deal value.'}{' '}
        This lead stays here as the history of how it was won.</Banner>
  ) : lead.st === 'lost' ? (
    <Banner tone="danger" title={<>Lost</>}>Kept so the reason is on record. Reopen by changing the status.</Banner>
  ) : lead.flag || stale ? (
    <Banner
      tone="warning"
      title={lead.flag ? 'Flagged for follow-up' : 'This lead has gone quiet'}
      action={
        lead.flag ? (
          <Btn variant="outline" size="sm" onClick={onToggleFlag}>
            Clear flag
          </Btn>
        ) : undefined
      }
    >
      {lead.flag
        ? `Someone marked this one to come back to.${stale ? ` It has also had no contact for ${age} days.` : ''}`
        : `No contact for ${age} days. Nothing is scheduled — it turned amber on its own.`}
      <div className="mt-1 text-small">
        Adding a note below clears the quiet flag, because the clock runs from the last thing you
        recorded.
      </div>
    </Banner>
  ) : null
}
