import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Avatar } from '@/shared/ui/Avatar'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { AVAIL } from '@/data/people'
import { availOn } from '@/domain/leave/leave'
import { now } from '@/shared/lib/clock'
import type { Person } from '@/data/types'
import type { standing } from '@/domain/quality/quality'
import { labelOf } from '@/shared/lib/format'
import { roleName } from '@/domain/auth/permissions'
import { Inline } from '@/shared/ui/Layout'
import { offFloor } from './personDetail'

export function PersonHead({
  person,
  sd,
  dis,
  isMe,
  mayEdit,
  maySeePersonal,
}: {
  person: Person
  sd: ReturnType<typeof standing> | null
  dis: boolean
  isMe: boolean
  mayEdit: boolean
  maySeePersonal: boolean
}) {
  const stageName = useStageName()
  return (
    <Card padded>
      <div className="flex flex-wrap items-center gap-3">
        <Inline gap={14} className="min-w-0">
          <Avatar name={person.n} style={{ width: 52, height: 52, fontSize: 'var(--text-lg)' }} />
          <div className="min-w-0">
            <Inline wrap gap={9}>
              <Chip kind={person.r === 'admin' ? 'b' : person.r === 'staff' ? 'n' : 'r'}>
                {roleName(person.r)}
              </Chip>
              {dis ? (
                <Chip kind="n">Disabled</Chip>
              ) : (
                <Chip kind={labelOf(AVAIL, availOn(person, now()))[1]}>{labelOf(AVAIL, availOn(person, now()))[0]}</Chip>
              )}
              {sd ? <Chip kind={sd[1]}>{sd[0]}</Chip> : null}
              {isMe ? <Chip kind="b">You</Chip> : null}
            </Inline>
            <div className="text-13 mt-1">
              {person.dep.length ? (
                person.dep.map(stageName).join(' · ')
              ) : offFloor(person) ? (
                'Not on the production floor'
              ) : (
                <span className="text-warning-strong">in no department, so nothing can be assigned to {isMe ? 'you' : 'them'}</span>
              )}
            </div>
            {person.e || (maySeePersonal && person.mob) ? (
              <div className="text-13 mt-0.5 flex flex-wrap gap-x-3 font-mono tabular-nums">
                {person.e ? <span className="min-w-0 truncate" title={person.e}>{person.e}</span> : null}
                {maySeePersonal && person.mob ? <span className="whitespace-nowrap">{person.mob}</span> : null}
              </div>
            ) : null}
          </div>
        </Inline>
        {mayEdit ? null : (
          <span className="ml-auto text-13">{isMe ? 'To change your details, ask a company admin.' : 'Changing this record needs permission to manage staff. Ask a company admin for access.'}</span>
        )}
      </div>

      {person.conflict ? (
        <Banner tone="warning" title="In a stage and its own QC" margin="14px 0 0">
          {person.n} is in both Typing and {stageName('Typing QC')}, so they could be asked to check their own
          typing. Assignment blocks it order by order, but the pairing itself is worth a decision.
        </Banner>
      ) : null}

      {dis ? (
        <Banner tone="danger" title="Disabled, takes no new work" margin="14px 0 0">
          Their history stays exactly as it is. Everything below still counts the work they did.
        </Banner>
      ) : null}
    </Card>
  )
}
