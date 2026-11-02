import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import type { Go } from '@/shared/hooks/useGo'
import { PAIRS, STAGES } from '@/data/org'
import { AVAIL } from '@/data/people'
import type { Assignments, Person } from '@/data/types'
import { whoName, findPerson } from '@/domain/people/roster'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { labelOf } from '@/shared/lib/format'
import { blockedBy } from '@/shared/lib/buttonProps'

interface Props {
  assign: Assignments
  everyone: readonly Person[]
  locked: string | null
  navigate: Go
  onAssignAll: () => void
  onPick: (stage: string, value: string) => void
}

export function OrderAssignmentTab({ assign, everyone, locked, navigate, onAssignAll, onPick }: Props) {
  const stageName = useStageName()
  return (
    <>
      <Card>
        <CardHead
          title="Who owns each stage"
          actions={
            <Btn variant="outline" size="sm" {...blockedBy(locked)} onClick={onAssignAll}>
              Assign all
            </Btn>
          }
        />
        <List bare>
          {STAGES.map((s) => {
            const a = assign[s]
            const person = a ? findPerson(everyone, a) : undefined
            const clash = !!person?.conflict && (s === 'Typing' || s === 'Typing QC')
            return (
              <ListItem
                key={s}
                icon={
                  <Avatar
                    name={a ? whoName(a) : null}
                    conflict={clash}
                    title={a ? `Open ${whoName(a)}` : 'Unassigned'}
                    onClick={a ? () => navigate({ to: '/staff/$personId', params: { personId: a } }) : undefined}
                  />
                }
                title={stageName(s)}
                detail={
                  <>
                    {a ? (
                      <LinkButton onClick={() => navigate({ to: '/staff/$personId', params: { personId: a } })}>{whoName(a)}</LinkButton>
                    ) : (
                      'Unassigned'
                    )}
                    {clash ? (
                      <>
                        {' · '}
                        <span className="text-bad">also assigned to the paired QC stage</span>
                      </>
                    ) : null}
                  </>
                }
                right={
                  <PersonPicker
                    style={{ minWidth: 170 }}
                    label={`Assign ${stageName(s)}`}
                    stage={s}
                    people={everyone}
                    disabled={!!locked}
                    {...(locked ? { why: locked } : {})}
                    value={a ?? ''}
                    placeholder="Choose"
                    {...(a ? { clear: 'Unassign' } : {})}
                    note={(x) => {
                      const off = x.avail !== 'ok' ? labelOf(AVAIL, x.avail)[0] : null
                      const did = wouldSelfReview(assign, s, x.id) ? `Did the ${stageName(PAIRS[s] ?? '')}` : null
                      return [off, did].filter(Boolean).join('. ') || undefined
                    }}
                    onChange={(v) => v !== (a ?? '') && onPick(s, v || '__clear')}
                    onOverTarget={(x) => x.id !== a && onPick(s, x.id)}
                  />
                }
              />
            )
          })}
        </List>
      </Card>

      <Banner tone="info" title="Self-review is blocked" top={16}>
        A person cannot QC a stage they performed, so anyone who worked {stageName('Typing')} is filtered out of the {stageName('Typing QC')} list on that order, and the same for {stageName('Search')} and {stageName('Search QC')}.
        <div className="mt-1 text-small">Configured under Quality → Segregation of duties.</div>
      </Banner>
    </>
  )
}
