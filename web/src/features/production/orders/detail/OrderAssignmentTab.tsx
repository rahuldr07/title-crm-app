import { useStageName } from '@/domain/company/naming'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import type { Go } from '@/shared/hooks/useGo'
import { ASSIGN_STAGES, PAIRS, STAGES } from '@/data/org'
import type { Assignments, Person } from '@/data/types'
import { whoName, findPerson } from '@/domain/people/roster'
import { wouldSelfReview } from '@/domain/assignment/narrow'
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
  const open = ASSIGN_STAGES.filter((s) => !assign[s]).length
  const filtered = Object.entries(PAIRS).some(([qc, worked]) => !!assign[worked] && !assign[qc])
  return (
    <>
      <Card>
        <CardHead
          title={open ? `Who owns each stage · ${open} unassigned` : 'Who owns each stage'}
          actions={
            <Btn variant={open && !locked ? 'primary' : 'outline'} size="sm" {...blockedBy(locked, !open && 'Every stage already has an owner.')} onClick={onAssignAll}>
              Assign all
            </Btn>
          }
        />
        <List bare>
          {STAGES.map((s) => {
            const branch = !ASSIGN_STAGES.includes(s)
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
                    ) : branch ? (
                      'Exception branch, given out when the order needs it'
                    ) : (
                      'Unassigned'
                    )}
                    {clash ? (
                      <>
                        {' · '}
                        <span className="text-destructive-strong">also assigned to the paired QC stage</span>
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
                      const did = wouldSelfReview(assign, s, x.id) ? `Did the ${stageName(PAIRS[s] ?? '')}` : null
                      return did ?? undefined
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

      {filtered ? (
      <Banner tone="info" title="Self-review is blocked" top={16}>
        A person cannot QC a stage they performed, so anyone who worked {stageName('Typing')} is filtered out of the {stageName('Typing QC')} list on that order, and the same for {stageName('Search')} and {stageName('Search QC')}.
        <div className="mt-1 text-13">Configured under Quality → Segregation of duties.</div>
      </Banner>
      ) : null}
    </>
  )
}
