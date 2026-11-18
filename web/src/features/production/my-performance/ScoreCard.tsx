import { Banner } from '@/shared/ui/Banner'
import { BarRow } from '@/shared/ui/Bar'
import { Card, Label } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { useWorkflow } from '@/domain/company/workflow'
import { scoreWord } from '@/domain/quality/quality.map'

export function ScoreCard({ scores }: { scores: readonly number[] }) {
  const { scale } = useWorkflow()
  const fives = scores.filter((v) => v === 5).length
  return (
    <Card padded>
      <Label>How your checks scored</Label>
      <Note size="label" margin="0 0 6px">
        One score per check. Bar: how many checks got it.
      </Note>
      {[5, 4, 3, 2, 1].map((v) => {
        const n = scores.filter((x) => x === v).length
        return (
          <BarRow
            key={v}
            cols="118px 1fr 100px"
            gap={11}
            padding="7px 0"
            label={`${v} · ${scoreWord(v, scale)}`}
            value={n}
            max={scores.length}
            tone={v >= 4 ? 'ok' : 'warn'}
            right={n ? `${n} time${n === 1 ? '' : 's'}` : 'never'}
          />
        )
      })}
      {scores.length && fives === scores.length ? (
        <Banner tone="success" title="Every check scored 5" margin="12px 0 0">
          Nothing raised across {scores.length} checks.
        </Banner>
      ) : null}
    </Card>
  )
}
