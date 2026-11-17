import { useState } from 'react'
import { Banner, Empty, Refusal } from '@/shared/ui/Banner'
import { Card, CardHead } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Tabs'
import { List, ListItem } from '@/shared/ui/List'
import { Chip } from '@/shared/ui/Chip'
import { Note } from '@/shared/ui/Layout'
import { useSession } from '@/domain/auth/SessionProvider'
import { accountName } from '@/domain/people/accountName'
import { useStaff } from '@/domain/people/roster'
import { useQualityCaps, useQualityStats } from '@/domain/quality/useQualityServer'
import { SPANS, spanLabel, windowOf, type Span } from '@/domain/quality/qualityView'
import { timeSummary } from '@/domain/orders/desk'
import { useTimeWorked } from '@/domain/orders/useDesk'
import { STAGE_TITLE, combine, rateText, scoreText } from '@/domain/quality/quality.map'
import { fmtDT, spanText, TZ2, toIst } from '@/shared/lib/format'

export function ServerPerformance() {
  const { account, me } = useSession()
  const caps = useQualityCaps()
  const [span, setSpan] = useState<Span>('all')
  const mine = useQualityStats(windowOf(span), 'own')
  const myId = account?.account_id
  const time = useTimeWorked({ ...windowOf(span), ...(myId ? { person_id: myId } : {}) })
  const worked = timeSummary(time.data ?? [], myId)
  const people = mine.data?.people ?? null
  const figures = people ? combine(people.filter((p) => p.id === account?.account_id)) : null
  const entries = (mine.data?.entries ?? []).filter((e) => e.ratedId === account?.account_id)
  const staff = useStaff()
  const who = (id: string) => (id === account?.account_id ? 'you' : accountName(id, staff, { accountId: account?.account_id, name: account?.name }, 'a teammate'))

  const ready = caps.own && !(mine.isError || (mine.data && mine.data.unread.includes('people')))

  return (
    <>
      <PageHead
        band
        title="How I’m doing"
        sub={`${me.n} · ${spanLabel(span)}`}
        figures={
          ready ? (
            <Kpis strip>
              <Kpi title="Your score" value={mine.isPending ? '…' : <span className="text-success-strong">{scoreText(figures?.overall ?? null)}</span>} detail="out of 5, the average of every rating in range" />
              <Kpi title="Work checked" value={mine.isPending ? '…' : (figures?.count ?? 0)} detail="pieces of your work a colleague reviewed" />
              <Kpi
                title="Defects"
                value={mine.isPending ? '…' : <span className={figures?.defects ? 'text-warning-strong' : 'text-success-strong'}>{figures?.defects ?? 0}</span>}
                tone={figures?.defects ? 'warn' : undefined}
                detail={figures?.count ? `${rateText(figures.defectRate)} of the checks` : 'nothing checked yet'}
              />
              <Kpi title="Accuracy" value={scoreText(figures?.accuracy ?? null)} detail="average" />
              <Kpi title="Completeness" value={scoreText(figures?.completeness ?? null)} detail="average" />
              <Kpi title="Formatting" value={scoreText(figures?.format ?? null)} detail="average" />
              <Kpi
                title="Time on orders"
                value={time.isPending ? '…' : spanText(worked.seconds * 1000)}
                detail={worked.seconds ? `across ${worked.orders} order${worked.orders === 1 ? '' : 's'} · ${worked.stages.map(([s, sec]) => `${s} ${spanText(sec * 1000)}`).join(' · ')}` : 'from Start to Pause or Finish'}
              />
            </Kpis>
          ) : undefined
        }
      />
      <Seg label="Period" style={{ marginBottom: 14 }} value={span} onChange={setSpan} options={SPANS} />
      {!caps.own ? (
        <Card padded>
          <Refusal cap="quality.own" what="see your ratings" />
        </Card>
      ) : mine.isError || (mine.data && mine.data.unread.includes('people')) ? (
        <Card padded>
          <Banner tone="danger" title="The ratings could not be read from the server" margin={0}>
            Reload to try again.
          </Banner>
        </Card>
      ) : (
        <>
          <Card top={16}>
            <CardHead title="Your latest checks" actions={<span className="text-muted-foreground text-13">{entries.length} shown</span>} />
            {mine.isPending ? (
              <div className="p-4 text-muted-foreground">Loading the ratings.</div>
            ) : mine.data?.unread.includes('entries') ? (
              <Banner tone="danger" margin="12px">
                The list of checks could not be read from the server.
              </Banner>
            ) : entries.length ? (
              <List bare>
                {entries.map((e) => (
                  <ListItem
                    key={e.id}
                    title={<span className="font-normal"><b>{e.order}</b> · {STAGE_TITLE[e.stage] ?? e.stage}</span>}
                    detail={
                      <>
                        Accuracy {e.accuracy} · Completeness {e.completeness} · Formatting {e.format}
                        {e.lowest ? ` · lowest: ${e.lowest}` : ''}. Rated by {who(e.raterId)}, {fmtDT(toIst(e.at))} {TZ2}.
                        {e.note ? <div>{e.note}</div> : null}
                      </>
                    }
                    right={
                      <Chip kind={e.defect ? 'd' : e.overall >= 4.5 ? 'v' : 'r'}>
                        {e.overall.toFixed(2)}
                        {e.defect ? ' · defect' : ''}
                      </Chip>
                    }
                  />
                ))}
              </List>
            ) : (
              <Empty icon="★">No rating of your work in this period yet.</Empty>
            )}
          </Card>
          <Note top={12}>
            Scores come from the server: a stage is rated 1 to 5 on accuracy, completeness and formatting by someone other than the person who did it. Time on orders counts from Start to Pause, Finish or check-out.
          </Note>
        </>
      )}
    </>
  )
}
