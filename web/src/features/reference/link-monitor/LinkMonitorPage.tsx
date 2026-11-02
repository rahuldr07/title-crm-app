import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useRef } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { focusElement } from '@/shared/ui/focus'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { Row, Rows } from '@/shared/ui/DetailList'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { useUi } from '@/shared/ui/UiProvider'
import { LSTATE, lastCheckAge, linkStats, nextLinkCheck, useBrokenLinks, type FlatLink } from '@/domain/counties/links'
import { daysSince, fmtDT, fmtDate, TZ } from '@/shared/lib/format'
import { WebLink } from '@/shared/ui/WebLink'
import { useSession } from '@/domain/auth/SessionProvider'
import { now } from '@/shared/lib/clock'
import { linkCheckRefusal, runLinkCheck, setCheckEvery, setCheckNotify, useCoverage } from '@/domain/counties/counties'
import { useCoverageWrites } from '@/domain/counties/useCoverageServer'
import { FixLink } from '@/shared/ui/FixLink'
import type { LinkStatus } from '@/data/types'
import { useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

const EVERY = [1, 2, 3, 7, 14]

const NOTIFY: [string, string][] = [
  ['admins', 'Company admins'],
  ['leads', 'Admins and department leads'],
  ['everyone', 'Everyone'],
]

const CAUSES: [LinkStatus, string][] = [
  ['broken', 'The page does not load at all — 404, timeout, or the host has gone'],
  ['moved', 'It redirects somewhere else. Still works, but the address on file is stale'],
  ['auth', 'It now asks for a login that the searchers do not have'],
  ['slow', 'It answers, but slowly enough to hold up a search'],
  ['none', 'No address on file. Nothing to check, and nothing for the searcher to open'],
]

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

  const byCause = CAUSES.map(([s]) => [s, bad.filter((x) => x.l.s === s)] as const).filter(
    ([, list]) => list.length,
  )

  const admins = staff.filter((s) => s.r === 'admin' && s.active !== false).map((s) => s.n)
  const every = server ? 'night' : check.every === 1 ? 'day' : `${check.every} days`
  const countiesHit = new Set(bad.map((x) => x.c.n)).size

  const toCoverage = (f?: 'ok' | 'gap') =>
    navigate({ to: '/counties', search: f ? { f } : {} })

  const runNow = () => {
    if (server) {
      void writes
        .runCheck()
        .then((failed) => toast(failed ?? 'Check started — results appear here in a few seconds'))
      return
    }
    const { refused, checked } = runLinkCheck(me)
    const stillBroken = linkStats().bad
    if (!refuse(refused)) return
    toast(
      checked
        ? `Checked — ${checked} link${checked === 1 ? '' : 's'} resolved, ${stillBroken} still not working`
        : `Checked — nothing new, ${stillBroken} still not working`,
    )
  }

  const fix = (x: FlatLink) =>
    openModal({
      title: `${x.lbl} link — ${x.c.n}, ${x.c.st}`,
      body: (
        <FixLink
          county={x.c}
          type={{ k: x.k, n: x.lbl, req: false, note: '' }}
          onCancel={closeModal}
          onDone={(message) => {
            closeModal()
            toast(message)
          }}
        />
      ),
    })

  return (
    <>
      <PageHead
        title="Link monitor"
        sub={`Every county link is checked every ${every}. Anything that stops working is reported here.`}
        actions={
          <>
            <Btn variant="outline" onClick={() => toCoverage()}>
              County coverage
            </Btn>
            {mayEdit ? <Btn onClick={runNow}>Run the check now</Btn> : null}
          </>
        }
      />

      <Fault text={fault} />
      {bad.length ? (
        <Banner
          tone="danger"
         
          title={`${bad.length} link${bad.length === 1 ? ' is' : 's are'} not working`}
        >
          Across {countiesHit} {countiesHit === 1 ? 'county' : 'counties'}. A searcher working{' '}
          {bad.length === 1 ? 'that county' : 'those counties'} is doing it without the portal.
          <div className="mt-1 text-small">
            Found by the check that ran {lastRun}. Notifying{' '}
            <b>{check.notify === 'admins' ? 'company admins' : check.notify}</b>.
          </div>
        </Banner>
      ) : (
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
          value={<span className="ok">{stats.by.ok}</span>}
          detail={`${stats.covered ? Math.round((stats.by.ok / stats.covered) * 100) : 0}% of what we hold`}
          icon="›"
          hint="Counties with every link working"
          onClick={() => toCoverage('ok')}
        />
        <Kpi
          title="Not working"
          value={<span className={stats.bad ? 'bad' : 'ok'}>{stats.bad}</span>}
          tone={stats.bad ? 'bad' : undefined}
          detail={stats.bad ? 'listed below' : 'none'}
          icon="›"
          hint={stats.bad ? 'What is broken and why' : 'Every county'}
          onClick={() => (stats.bad ? focusElement(broken.current) : toCoverage())}
        />
        <Kpi
          title="No link at all"
          value={<span className={stats.by.none ? 'warn' : 'gr'}>{stats.by.none}</span>}
          tone={stats.by.none ? 'warn' : undefined}
          detail="nothing to check"
          icon="›"
          hint="Counties missing an address"
          onClick={() => toCoverage('gap')}
        />
        <Kpi
          title="Next check"
          value={
            <span className="text-h2">{due ? 'Due now' : fmtDate(nextLinkCheck())}</span>
          }
          tone={due ? 'warn' : undefined}
          detail={`every ${every}`}
          icon="›"
          hint="How the check runs"
          onClick={() => focusElement(schedule.current)}
        />
      </Kpis>

      {bad.length ? (
        <>
          <div ref={broken}>
            <SectionHead>What is broken, grouped by what went wrong</SectionHead>
          </div>
          {byCause.map(([s, list]) => (
            <Card key={s} bottom={13}>
              <CardHead
                title={LSTATE[s][0]}
                actions={
                  <Chip kind={LSTATE[s][1]}>
                    {list.length} link{list.length === 1 ? '' : 's'}
                  </Chip>
                }
              />
              <DataTable
                frame={false}
                noun="links"
                min={820}
                cols={[
                  { l: 'County', w: 160, f: 0 },
                  { l: 'Link', w: 120, f: 0 },
                  { l: 'What happened' },
                  { l: 'Broken for', w: 130, f: 0 },
                  { l: '', w: 120, f: 0 },
                ]}
                rows={list.map((x) => {
                  const days = x.l.since ? daysSince(x.l.since) : null
                  return {
                    id: `${x.c.st}-${x.c.n}-${x.k}`,
                    c: [
                      { v: <b>{x.c.n}</b>, s: x.c.st, sort: x.c.n },
                      { v: x.lbl },
                      {
                        raw: (
                          <>
                            <div className="v text-small">{x.l.err || '—'}</div>
                            <div className="s mono text-label">
                              {x.l.u ? <WebLink address={x.l.u} /> : 'no address'}
                            </div>
                            {x.l.at ? (
                              <div className="s text-label">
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
                          <span className={days !== null && days > 7 ? 'bad' : 'warn'}>
                            {days !== null ? `${days} days` : '—'}
                          </span>
                        ),
                        mono: true,
                        sort: days ?? undefined,
                      },
                      {
                        raw: mayEdit ? (
                          <Btn
                            variant="outline"
                            size="sm"
                            aria-label={`Fix the ${x.lbl} link for ${x.c.n}`}
                            onClick={() => fix(x)}
                          >
                            Fix
                          </Btn>
                        ) : null,
                      },
                    ],
                  }
                })}
                emptyText="Every link that failed this way has been fixed. Run the check again to confirm."
              />
            </Card>
          ))}
        </>
      ) : null}

      <div ref={schedule}>
        <SectionHead>The check</SectionHead>
      </div>
      <Fault text={scheduleFault} />
      <div className="two">
        <Card padded>
          <Label>Schedule</Label>
          <Fields>
            <Field
              label="Run every"
              hint="County portals change without warning. Three days keeps it fresh without hammering them."
            >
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
            <Rows>
              <Row
                icon={<span className="gr">·</span>}
                title="Last run"
                detail={check.last ? `${fmtDT(check.last)} ${TZ}` : 'Not yet run'}
                right={<span className="gr mono text-label">{lastRun}</span>}
              />
              <Row
                icon={<span className={due ? 'warn' : 'gr'}>·</span>}
                title="Next run"
                detail={fmtDate(nextLinkCheck())}
                right={
                  <span className={`${due ? 'warn' : 'gr'} mono text-label`}>
                    {due ? 'due now' : 'scheduled'}
                  </span>
                }
              />
            </Rows>
          </div>
        </Card>

        <Card padded>
          <Label>What counts as broken</Label>
          <Rows>
            {CAUSES.map(([s, what]) => (
              <div className="rw tagged" key={s}>
                <span>
                  <Chip kind={LSTATE[s][1]}>{LSTATE[s][0]}</Chip>
                </span>
                <span className="gr text-small">
                  {what}
                </span>
                <span />
              </div>
            ))}
          </Rows>
          <Note top={12}>
            A redirect is reported rather than followed silently — a county that moved its portal
            usually changed how the search works too.
          </Note>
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
