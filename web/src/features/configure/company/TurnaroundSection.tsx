import { useEffect } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useSlaBook } from '@/domain/sla/slaBook'
import { Note } from '@/shared/ui/Layout'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { focusElement } from '@/shared/ui/focus'
import { ClientPromise } from './ClientPromise'
import { ClockRuns } from './ClockRuns'
import { StageBudgets } from './StageBudgets'
import { useTurnaroundDraft } from './useTurnaroundDraft'
import { DraftBar } from '@/shared/ui/DraftBar'

const IDS: Record<string, string> = { 'Client promise': 'set-promise', 'Stage budgets': 'set-budgets', 'How the clock runs': 'set-clock' }

function Turnaround() {
  const { sub } = useSearch({ strict: false })
  const sla = useSlaBook()
  const draft = useTurnaroundDraft()
  const locked = sla.server && !sla.settings
  const unread = locked ? (
    <Note margin={0}>
      {sla.caps.view
        ? 'These settings could not be read from the server, so they are seed values and locked. Reload to try again.'
        : 'Your account cannot view workflow settings on the server, so these are seed values and locked.'}
    </Note>
  ) : null

  useEffect(() => {
    const el = sub ? document.getElementById(IDS[sub] ?? '') : null
    el?.focus({ preventScroll: true })
    focusElement(el)
  }, [sub])

  return (
    <>
      <ClientPromise id="set-promise" draft={draft} />
      <SettingsSection id="set-budgets" title="Stage budgets" sub="The share of the promise each stage may use. An order that goes over its share is flagged for the lead.">
        {unread}
        {sla.server && sla.settings && sla.unread.includes('holidays') ? (
          <Note margin={0}>The holidays could not be read from the server, so they are not shown. Reload to try again.</Note>
        ) : null}
        {sla.server && sla.settings && sla.tierSplits ? (
          <Note margin={0}>
            {sla.tierSplits} split{sla.tierSplits === 1 ? '' : 's'} by tier (priority or rush) exist on the server. They are applied to orders but not editable here yet.
          </Note>
        ) : null}
        <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
          <StageBudgets draft={draft} />
        </fieldset>
      </SettingsSection>
      <SettingsSection id="set-clock" title="How the clock runs" sub="When the clock starts, when it runs and when it pauses.">
        {unread}
        <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
          <ClockRuns />
        </fieldset>
      </SettingsSection>
      <DraftBar drafts={[draft.handle]} busy={draft.saving} />
    </>
  )
}

export default function TurnaroundSection() {
  return (
    <RequireCap cap="people">
      <Turnaround />
    </RequireCap>
  )
}
