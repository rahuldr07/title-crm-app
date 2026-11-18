import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useRef } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Card, Label } from '@/shared/ui/Card'
import { LinkPill } from '@/shared/ui/LinkPill'
import { List, ListItem } from '@/shared/ui/List'
import { Field, Fields } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { focusElement } from '@/shared/ui/focus'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { useUi } from '@/shared/ui/UiProvider'
import { LSTATE, lastCheckAge, linkStats, nextLinkCheck, useBrokenLinks, type FlatLink } from '@/domain/counties/links'
import { daysSince, fmtDate, fmtDT, fmtTime, TZ } from '@/shared/lib/format'
import { NOTIFY, everyText } from '@/domain/counties/linkCheckText'
import { CopyButton } from '@/shared/ui/CopyButton'
import { WebLink } from '@/shared/ui/WebLink'
import { useSession } from '@/domain/auth/SessionProvider'
import { now } from '@/shared/lib/clock'
import { linkCheckRefusal, setCheckEvery, setCheckNotify, useCoverage } from '@/domain/counties/counties'
import { useCoverageWrites } from '@/domain/counties/useCoverageServer'
import { FixLink } from '@/shared/ui/FixLink'
import type { LinkStatus } from '@/data/types'
import { useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const EVERY = [1, 2, 3, 7, 14]

const DEMO_CHECK = 'The demo cannot reach county sites. Open a link from Fix to check it yourself.'

const CAUSES: LinkStatus[] = ['broken', 'moved', 'auth', 'slow', 'none']

function LinkMonitor() {
  const staff = useStaff()
  const { me } = useSession()
  const locked = linkCheckRefusal(me)
  const mayEdit = !locked
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const { counties, check, server } = useCoverage()
  const writes = useCoverageWrites()
  const [fault, refuse] = useRefusal()
  const [scheduleFault, refuseSchedule] = useRefusal()
  const broken = useRef<HTMLHeadingElement>(null)
  const schedule = useRef<HTMLHeadingElement>(null)

  const stats = linkStats()
  const bad = useBrokenLinks()
  const due = now() >= nextLinkCheck()
  const lastRun = lastCheckAge() ?? 'never'

  const byCause = CAUSES.flatMap((s) => bad.filter((x) => x.l.s === s))

  const admins = staff.filter((s) => s.r === 'admin' && s.active !== false).map((s) => s.n)
  const every = server ? 'night' : everyText(check.every)

  const toCoverage = (f?: 'ok' | 'gap') =>
    navigate({ to: '/counties', search: f ? { f } : {} })

  const runNow = () =>
    void writes.runCheck().then((failed) => {
      if (refuse(failed)) toast({ tone: 'info', title: 'Check started', rec: 'Link monitor', text: 'Results appear here in a few seconds.' })
    })

  const fix = (x: FlatLink) =>
    openModal({
      title: `${x.lbl} link — ${x.c.n}, ${x.c.st}`,
      body: (
        <FixLink
          county={x.c}
          type={{ k: x.k, n: x.lbl, req: false, note: '' }}
          onCancel={closeModal}
          onDone={(spec) => {
            closeModal()
            toast(spec)
          }}
        />
      ),
    })

  return (
    <>
      <PageHead
        band
        title="Link monitor"
        sub={`Checked every ${every}`}
        actions={
          <>
            <Btn variant="outline" onClick={() => toCoverage()}>
              County coverage
            </Btn>
            {mayEdit ? (
              <Btn onClick={runNow} {...blockedBy(!server && DEMO_CHECK)}>
                Run the check now
              </Btn>
            ) : null}
          </>
        }
      />

      <Fault text={fault} />
      {bad.length ? null : (
        <Banner tone="success" title="Every link is working">
          Last checked {lastRun}.
        </Banner>
      )}

      <Kpis>
        <Kpi
          title="Links on file"
          value={stats.covered}
          detail={`of ${stats.total} possible across ${counties.length} counties`}
          icon="›"
          hint="Every county"
          onClick={() => toCoverage()}
        />
        <Kpi
          title="Working"
          value={stats.by.ok} valueTone="ok"
          detail={`${stats.covered ? Math.round((stats.by.ok / stats.covered) * 100) : 0}% of what we hold`}
          icon="›"
          hint="Counties with every link working"
          onClick={() => toCoverage('ok')}
        />
        <Kpi
          title="Not working"
          value={stats.bad} valueTone={stats.bad ? 'bad' : 'ok'}
          tone={stats.bad ? 'bad' : undefined}
          detail={stats.bad ? 'listed below' : 'none'}
          icon="›"
          hint={stats.bad ? 'What is broken and why' : 'Every county'}
          onClick={() => (stats.bad ? focusElement(broken.current) : toCoverage())}
        />
        <Kpi
          title="No link at all"
          value={stats.by.none} valueTone={stats.by.none ? 'warn' : undefined}
          tone={stats.by.none ? 'warn' : undefined}
          detail="nothing to check"
          icon="›"
          hint="Counties missing an address"
          onClick={() => toCoverage('gap')}
        />
        <Kpi
          title="Next check"
          value={due ? 'Due now' : `${DAYS[nextLinkCheck().getDay()] ?? ''} ${fmtTime(nextLinkCheck())}`}
          valueSize="var(--text-page)"
          tone={due ? 'warn' : undefined}
          detail={`${due ? '' : `${TZ} · `}${fmtDate(nextLinkCheck())} · every ${every}`}
          icon="›"
          hint="How the check runs"
          onClick={() => focusElement(schedule.current)}
        />
      </Kpis>

      {bad.length ? (
        <>
          <div ref={broken}>
            <SectionHead>Not working</SectionHead>
          </div>
          <DataTable
            noun="links"
            min={820}
            mobile="cards"
            paged={false}
            cols={[
              { l: 'County', w: 160, f: 0, card: 'primary' },
              { l: 'Link', w: 120, f: 0, card: 'secondary' },
              { l: 'Problem', w: 150, f: 0, card: 'secondary' },
              { l: 'What happened', card: 'secondary' },
              { l: 'Broken for', w: 110, f: 0, card: 'secondary' },
              ...(mayEdit ? [{ l: '', w: 90, f: 0, pin: 'end' as const }] : []),
            ]}
            rows={byCause.map((x) => {
              const days = x.l.since ? daysSince(x.l.since) : null
              return {
                id: `${x.c.st}-${x.c.n}-${x.k}`,
                c: [
                  { v: <b>{x.c.n}</b>, s: x.c.st, sort: x.c.n },
                  { v: x.lbl },
                  { raw: <LinkPill status={x.l.s} />, sort: LSTATE[x.l.s][0] },
                  {
                    raw: (
                      <>
                        <div className="text-13">{x.l.err || '—'}</div>
                        <div className="tf-cell-sub flex max-w-80 items-center gap-1 font-mono tabular-nums text-13" title={x.l.u || undefined}>
                          {x.l.u ? (
                            <>
                              <span className="min-w-0 truncate [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center">
                                <WebLink address={x.l.u} />
                              </span>
                              <CopyButton value={x.l.u} what="link" />
                            </>
                          ) : 'no address'}
                        </div>
                        {x.l.at ? (
                          <div className="tf-cell-sub text-13">
                            Checked {fmtDT(x.l.at)} {TZ}
                            {x.l.ms !== undefined ? ` · ${x.l.ms} ms` : ''}
                          </div>
                        ) : null}
                      </>
                    ),
                    sort: x.l.err || undefined,
                  },
                  {
                    v: (
                      <span className={days !== null && days > 7 ? 'text-destructive-strong' : 'text-warning-strong'}>
                        {days !== null ? `${days} days` : '—'}
                      </span>
                    ),
                    mono: true,
                    sort: days ?? undefined,
                  },
                  ...(mayEdit
                    ? [
                        {
                          raw: (
                            <Btn variant="outline" size="sm" aria-label={`Fix the ${x.lbl} link for ${x.c.n}`} onClick={() => fix(x)}>
                              Fix
                            </Btn>
                          ),
                        },
                      ]
                    : []),
                ],
              }
            })}
            emptyText="Every link that failed has been fixed. Run the check again to confirm."
          />
        </>
      ) : null}

      <div ref={schedule}>
        <SectionHead>The check</SectionHead>
      </div>
      <Fault text={scheduleFault} />
      <div className="max-w-140">
        <Card padded>
          <Label>Schedule</Label>
          <Fields>
            <Field label="Run every">
              <Select
                field
                id="lc-e"
                disabled={!!locked || server}
                aria-describedby={locked ? 'lc-locked' : undefined}
                value={String(check.every)}
                onChange={(v) => refuseSchedule(setCheckEvery(me, Number(v)))}
                options={EVERY.map((d) => [String(d), `${d} day${d === 1 ? '' : 's'}`] as const)}
              />
            </Field>
            <Field
              label="Tell"
              hint={server ? <>Everyone who manages counties.</> : <>Currently {admins.join(', ') || 'nobody'}.</>}
            >
              <Select
                field
                id="lc-n"
                disabled={!!locked || server}
                aria-describedby={locked ? 'lc-locked' : undefined}
                value={check.notify}
                onChange={(v) => refuseSchedule(setCheckNotify(me, v))}
                options={NOTIFY}
              />
            </Field>
          </Fields>
          {locked ? (
            <Note id="lc-locked" top={10}>
              {locked}
            </Note>
          ) : server ? (
            <Note top={10}>The server checks every link nightly. Use “Run the check now” for an extra pass.</Note>
          ) : null}

          <div className="mt-4">
            <List>
              <ListItem
                title="Last run"
                detail={check.last ? `${fmtDT(check.last)} ${TZ}` : 'Not yet run'}
                right={<span className="font-mono tabular-nums text-13">{lastRun}</span>}
              />
            </List>
          </div>
        </Card>

      </div>
    </>
  )
}

export default function LinkMonitorRoute() {
  return (
    <ErrorBoundary what="Link monitor">
      <LinkMonitor />
    </ErrorBoundary>
  )
}
