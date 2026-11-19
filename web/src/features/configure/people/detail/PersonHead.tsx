import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Avatar } from '@/shared/ui/Avatar'
import { Chip } from '@/shared/ui/Chip'
import { now } from '@/shared/lib/clock'
import type { Person } from '@/data/types'
import type { standing } from '@/domain/quality/quality'
import { roleName } from '@/domain/auth/permissions'
import { useLedger } from '@/domain/attendance/timeclock'
import { peopleRows, stateChip } from '@/features/configure/people/peopleRows'
import { offFloor } from './personDetail'

export function PersonHead({
  person,
  sd,
  dis,
  isMe,
  mayEdit,
}: {
  person: Person
  sd: ReturnType<typeof standing> | null
  dis: boolean
  isMe: boolean
  mayEdit: boolean
}) {
  const stageName = useStageName()
  useLedger()
  const row = peopleRows([person], now(), {})[0]
  const where = person.dep.length ? person.dep.map((d) => stageName(d)).join(' · ') : offFloor(person) ? 'Not on the production floor' : 'In no department'
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <Avatar big name={person.n} state={row?.state} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {row ? <Chip kind={stateChip(row)}>{row.stateWord}</Chip> : null}
            {sd ? <Chip kind={sd[1]}>{sd[0]}</Chip> : null}
            {isMe ? <Chip kind="b">You</Chip> : null}
          </div>
          <p className="mt-1 text-13">{[where, roleName(person.r), person.srv?.code ? `employee ID ${person.srv.code}` : ''].filter(Boolean).join(' · ')}</p>
          {isMe && !mayEdit ? <p className="mt-1 text-13">To change your details, ask a company admin.</p> : null}
        </div>
      </div>

      {person.conflict ? (
        <Banner tone="warning" title="In a stage and its own QC" margin="16px 0 0">
          {person.n} is in both Typing and {stageName('Typing QC')}, so they could be asked to check their own typing. Assignment blocks it order by order, but the pairing itself is worth a decision.
        </Banner>
      ) : null}

      {dis ? (
        <Banner tone="danger" title="Disabled, takes no new work" margin="16px 0 0">
          Their history stays exactly as it is. Everything below still counts the work they did.
        </Banner>
      ) : null}
    </>
  )
}
