import { Card } from '@/shared/ui/Card'
import { Row, Rows } from '@/shared/ui/DetailList'
import { SectionHead } from '@/shared/ui/PageHead'
import { QC_FIX, type QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'

export function OneOffs({ oneOffs, below }: { oneOffs: [reason: string, count: number][]; below: QcEntry[] }) {
  return (
    <>
      <SectionHead>Worth knowing — these came up once</SectionHead>
      <Card className="overflow-hidden">
        <Rows bare>
          {oneOffs.map(([reason]) => {
            const x = below.find((y) => y.note === reason)
            return (
              <Row
                key={reason}
                icon={<span className="text-lead">○</span>}
                title={<span className="text-body">{reason}</span>}
                detail={`${x?.crit} · ${x?.order} · ${x ? fmtDate(x.d) : ''}${QC_FIX[reason] ? ` — ${QC_FIX[reason]}` : ''}`}
              />
            )
          })}
        </Rows>
      </Card>
    </>
  )
}
