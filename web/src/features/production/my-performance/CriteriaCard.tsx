import { Banner } from '@/shared/ui/Banner'
import { BarRow } from '@/shared/ui/Bar'
import { Card, Label } from '@/shared/ui/Card'
import { listOf } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'

interface Axis {
  name: string
  n: number
  avg: number | null
}

export function CriteriaCard({
  axes,
  strongest,
  raised,
  checked,
}: {
  axes: Axis[]
  strongest: Axis[]
  raised: number
  checked: number
}) {
  return (
    <Card padded>
      <Label>What you’re doing well, and where marks come off</Label>
      <Note size="label" margin="0 0 6px">
        The bar is how many times marks came off for each; the line under the name is its average out of 5.
      </Note>
      {axes.map((a) => (
        <BarRow
          key={a.name}
          cols="118px 1fr 100px"
          gap={11}
          padding="7px 0"
          label={
            <>
              {a.name}
              <span className="block text-xs font-normal">{a.avg === null ? 'not rated' : `averages ${a.avg.toFixed(2)}`}</span>
            </>
          }
          value={a.n}
          max={raised}
          tone={a.n ? 'warn' : 'ok'}
          right={a.n ? `${a.n} time${a.n === 1 ? '' : 's'}` : 'never'}
        />
      ))}
      {strongest.length ? (
        <Banner tone="success" title={`Doing well: ${listOf(strongest.map((c) => c.name))}`} margin="12px 0 0">
          Nothing raised across {checked} checks.
        </Banner>
      ) : null}
    </Card>
  )
}
