import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Field, Fields } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { lastCheckAge } from '@/domain/counties/links'
import { fmtDT, TZ } from '@/shared/lib/format'
import { NOTIFY } from '@/domain/counties/linkCheckText'
import { useSession } from '@/domain/auth/SessionProvider'
import { linkCheckRefusal, setCheckEvery, setCheckNotify, useCoverage } from '@/domain/counties/counties'
import { useStaff } from '@/domain/people/roster'

const EVERY = [1, 2, 3, 7, 14]

export function CheckSchedule() {
  const staff = useStaff()
  const { me } = useSession()
  const { check, server } = useCoverage()
  const locked = linkCheckRefusal(me)
  const [fault, refuse] = useRefusal()
  const admins = staff.filter((s) => s.r === 'admin' && s.active !== false).map((s) => s.n)

  return (
    <>
      <Fault text={fault} />
      <Fields>
        <Field label="Run every">
          <Select
            field
            id="lc-e"
            disabled={!!locked || server}
            aria-describedby={locked ? 'lc-locked' : undefined}
            value={String(check.every)}
            onChange={(v) => refuse(setCheckEvery(me, Number(v)))}
            options={EVERY.map((d) => [String(d), `${d} day${d === 1 ? '' : 's'}`] as const)}
          />
        </Field>
        <Field label="Tell" hint={server ? <>Everyone who manages counties.</> : <>Currently {admins.join(', ') || 'nobody'}.</>}>
          <Select
            field
            id="lc-n"
            disabled={!!locked || server}
            aria-describedby={locked ? 'lc-locked' : undefined}
            value={check.notify}
            onChange={(v) => refuse(setCheckNotify(me, v))}
            options={NOTIFY}
          />
        </Field>
      </Fields>
      {locked ? (
        <Note id="lc-locked" top={10}>
          {locked}
        </Note>
      ) : server ? (
        <Note top={10}>The server checks every link nightly. Use “Check links now” for an extra pass.</Note>
      ) : null}

      <div className="mt-4">
        <List>
          <ListItem
            title="Last run"
            detail={check.last ? `${fmtDT(check.last)} ${TZ}` : 'Not yet run'}
            right={<span className="font-mono tabular-nums text-13">{lastCheckAge() ?? 'never'}</span>}
          />
        </List>
      </div>
    </>
  )
}
