import { Banner } from '@/shared/ui/Banner'
import { BarList } from '@/shared/ui/BarCharts'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { useWorkflow } from '@/domain/company/workflow'
import { scoreWord } from '@/domain/quality/quality.map'

export function ScoreCard({ scores }: { scores: readonly number[] }) {
  const { scale } = useWorkflow()
  const fives = scores.filter((v) => v === 5).length
  return (
    <Card>
      <CardHead title="Your scores from QC" />
      <CardBody>
        <Note size="label" margin="0 0 6px">
          One score per check. Bar: how many checks got it.
        </Note>
        <BarList
          label="How many checks got each score"
          max={scores.length}
          rows={[5, 4, 3, 2, 1].map((v) => {
            const n = scores.filter((x) => x === v).length
            return { id: String(v), label: `${v} · ${scoreWord(v, scale)}`, segs: [{ tone: v >= 4 ? 'accent' : 'amber', value: n }], value: n ? `${n} time${n === 1 ? '' : 's'}` : 'never' }
          })}
        />
        {scores.length && fives === scores.length ? (
          <Banner tone="success" title="Every check scored 5" margin="12px 0 0">
            Nothing raised across {scores.length} checks.
          </Banner>
        ) : null}
      </CardBody>
    </Card>
  )
}
