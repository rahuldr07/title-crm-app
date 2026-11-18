import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { QC_FIX, type QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { useWorkflow } from '@/domain/company/workflow'
import { scoreWord } from '@/domain/quality/quality.map'

export function OneOffs({ oneOffs, below }: { oneOffs: [reason: string, count: number][]; below: QcEntry[] }) {
  const { scale } = useWorkflow()
  return (
    <>
      <SectionHead>Worth knowing: these came up once</SectionHead>
      <Card className="overflow-hidden">
        <List bare>
          {oneOffs.map(([reason]) => {
            const x = below.find((y) => y.note === reason)
            return (
              <ListItem
                key={reason}
                icon={<span className="text-base">○</span>}
                title={<span className="text-sm">{reason}</span>}
                detail={`${x ? `${`${x.score} ${scoreWord(x.score, scale)}`.trim()} · ${x.order} · ${fmtDate(x.d)}` : ''}${QC_FIX[reason] ? ` — ${QC_FIX[reason]}` : ''}`}
              />
            )
          })}
        </List>
      </Card>
    </>
  )
}
