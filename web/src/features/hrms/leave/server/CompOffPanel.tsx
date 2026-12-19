import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import { useVariant } from '@/shared/lib/appearance'
import { dayLabel } from '@/shared/lib/ist'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { compKindText, compOffState, daysText, plural } from '@/domain/leave/leave.map'
import { CompOffClaimForm } from '@/shared/editors/requests/CompOffClaimForm'

export function CompOffPanel() {
  const reference = useVariant() === 'reference'
  const book = useLeaveBook()
  const { toast } = useUi()
  const hasType = book.types.some((t) => t.is_comp_off)
  const claims = book.compOffs
  const toDecide = claims.filter((c) => c.status === 'waiting' && c.can_decide).length
  const go = useGo()

  return (
    <>
      {hasType ? null : (
        <Banner tone="warning" title="No compensatory leave is set up">
          Working a rest day or a holiday earns nothing until a company admin adds a compensatory kind of leave in Settings, under {reference ? 'Leave rules and types' : 'Leave policy and kinds'}.
        </Banner>
      )}
      <Card>
        <CardHead title="Days you worked and can claim" />
        <CompOffClaimForm onDone={toast} />
      </Card>
      <Card top={16}>
        <CardHead
          title="Claims"
          actions={
            toDecide ? (
              <Btn size="sm" variant="outline" onClick={() => go({ to: '/approvals', search: { kind: 'compoff' } })}>
                {toDecide} to decide in Approvals
              </Btn>
            ) : undefined
          }
        />
        {claims.length ? (
          <List bare>
            {claims.map((c) => {
              const [label, kind] = compOffState(c.status)
              return (
                <ListItem
                  key={c.id}
                  icon={<span className="text-warning-text text-base">◷</span>}
                  title={`${c.full_name} — ${dayLabel(c.work_on)} · ${plural(daysText(c.days), 'day')}`}
                  detail={
                    <>
                      <span className="block">
                        {compKindText(c.kind)}
                        {c.expires_on ? ` · use by ${dayLabel(c.expires_on)}` : ''}
                      </span>
                      {c.decision_note ? <span className="block">Note: {c.decision_note}</span> : null}
                    </>
                  }
                  right={<Chip kind={kind}>{label}</Chip>}
                />
              )
            })}
          </List>
        ) : (
          <CardBody>
            <Note>No compensatory claims yet.</Note>
          </CardBody>
        )}
      </Card>
    </>
  )
}
