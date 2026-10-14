import { useState } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Seg } from '@/shared/ui/Tabs'
import { Note } from '@/shared/ui/Layout'
import { useClients } from '@/domain/company/clients'
import { accountName } from '@/domain/people/accountName'
import { useStaff } from '@/domain/people/roster'
import { useSession } from '@/domain/auth/SessionProvider'
import { useQualityCaps, useQualitySettings, useQualityStats } from '@/domain/quality/useQualityServer'
import { SPANS, spanLabel, windowOf, type Span } from '@/domain/quality/qualityView'
import { STAGE_TITLE, combine, defectLine, rateText, scoreText, type Figures } from '@/domain/quality/quality.map'

interface Row extends Figures {
  id: string
}

function Table({ label, first, rows, name }: { label: string; first: string; rows: Row[]; name: (id: string) => string }) {
  return (
    <MatrixTable label={label} min={640}>
      <thead>
        <tr>
          <Th>{first}</Th>
          <Th num>Rated</Th>
          <Th num>Defects</Th>
          <Th num>Defect rate</Th>
          <Th num>Accuracy</Th>
          <Th num>Completeness</Th>
          <Th num>Formatting</Th>
          <Th num>Quality</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>
              <b>{name(r.id)}</b>
            </td>
            <td className="n">{r.count}</td>
            <td className={`n ${r.defects ? 'warn' : 'gr'}`}>{r.defects || '—'}</td>
            <td className="n">{rateText(r.defectRate)}</td>
            <td className="n">{scoreText(r.accuracy)}</td>
            <td className="n">{scoreText(r.completeness)}</td>
            <td className="n">{scoreText(r.format)}</td>
            <td className="n">{scoreText(r.overall)}</td>
          </tr>
        ))}
      </tbody>
    </MatrixTable>
  )
}

export function ServerQuality() {
  const caps = useQualityCaps()
  const settings = useQualitySettings()
  const clients = useClients()
  const staff = useStaff()
  const { account } = useSession()
  const [span, setSpan] = useState<Span>('all')
  const stats = useQualityStats(windowOf(span), 'team')

  if (!caps.view)
    return (
      <Card padded>
        <Banner kind="r" icon="⚿" title="Team quality is not shown to this account" margin={0}>
          It needs the “quality.view” capability, and the server has not given it to your account. A company admin can change that.
        </Banner>
      </Card>
    )

  const data = stats.data
  const people = data?.people ?? []
  const all = combine(people)
  const nameOfPerson = (id: string) => accountName(id, staff, { accountId: account?.account_id, name: account?.name })
  const nameOfClient = (id: string) => clients.find((c) => c.id === id)?.n ?? 'A client'

  return (
    <>
      <Seg label="Period" style={{ marginBottom: 14 }} value={span} onChange={setSpan} options={SPANS} />
      {stats.isError ? (
        <Banner kind="d" icon="⚑" title="The quality figures could not be read from the server">
          Reload to try again.
        </Banner>
      ) : stats.isPending ? (
        <Card padded>Loading the quality figures.</Card>
      ) : (
        <>
          {data && data.unread.length ? (
            <Banner kind="r" icon="◔" title="Some figures could not be read">
              {data.unread.join(', ')} did not load, so those tables are left out.
            </Banner>
          ) : null}
          <Kpis>
            <Kpi title="Rated" value={all.count.toLocaleString()} detail={spanLabel(span)} />
            <Kpi title="Average score" value={scoreText(all.overall)} detail="out of 5 across every rating" />
            <Kpi title="Defects" value={<span className={all.defects ? 'warn' : 'ok'}>{all.defects}</span>} tone={all.defects ? 'warn' : undefined} detail={`${rateText(all.defectRate)} of the ratings`} />
            <Kpi title="Rating before sending" value={settings.required === null ? '—' : settings.required ? 'Required' : 'Optional'} detail={defectLine(settings.defectAt)} />
          </Kpis>

          {!all.count ? (
            <Card top={16}>
              <Empty icon="★">Nothing has been rated in this period yet.</Empty>
            </Card>
          ) : (
            <>
              {data?.departments ? (
                <Card top={16}>
                  <div className="ch">
                    <h2>By department</h2>
                    <div className="r gr text-small">the work stage that was rated</div>
                  </div>
                  <div className="tsc">
                    <Table label="Quality by department" first="Stage" rows={data.departments} name={(id) => STAGE_TITLE[id] ?? id} />
                  </div>
                </Card>
              ) : null}
              {data?.people ? (
                <Card top={16}>
                  <div className="ch">
                    <h2>By person</h2>
                    <div className="r gr text-small">{people.length} rated</div>
                  </div>
                  <div className="tsc">
                    <Table label="Quality by person" first="Staff" rows={[...people].sort((a, b) => b.count - a.count)} name={nameOfPerson} />
                  </div>
                </Card>
              ) : null}
              {data?.clients ? (
                <Card top={16}>
                  <div className="ch">
                    <h2>By client</h2>
                  </div>
                  <div className="tsc">
                    <Table label="Quality by client" first="Client" rows={[...data.clients].sort((a, b) => b.count - a.count)} name={nameOfClient} />
                  </div>
                </Card>
              ) : null}
            </>
          )}
          <Note top={12}>
            Every figure is computed by the server from the ratings in the period. Time-against-budget and the QC log are not on the server yet, so they are left out. <Chip kind="n">server</Chip>
          </Note>
        </>
      )}
    </>
  )
}
