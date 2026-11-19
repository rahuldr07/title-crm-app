import { useStageName } from '@/domain/company/naming'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DetailRow } from '@/shared/ui/DetailList'
import { settlement } from '@/domain/payroll/settlement'
import { inr } from '@/domain/company/money'
import { fmtDate, parseUsDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'

const amount = (v: number) => <b className="font-mono tabular-nums">{`${v < 0 ? '−' : ''}${inr(Math.abs(v))}`}</b>

export function Leaver({ p, onOpen }: { p: Person; onOpen: () => void }) {
  const stageName = useStageName()
  const f = settlement(p, p.leaving)
  return (
    <Card padded bottom={14}>
      <Inline align={false} justify="space-between" gap={12} wrap className="pb-3">
        <Inline gap={12}>
          <Avatar name={p.n} title={`Open ${p.n}`} onClick={onOpen} />
          <div>
            <b className="text-base">{p.n}</b>
            <div className="text-13 text-ink2">
              {p.dep.map(stageName).join(', ')} · joined {p.doj ? `${fmtDate(parseUsDate(p.doj))} IST` : 'date not on record'} · last day{' '}
              {p.leaving ? `${fmtDate(p.leaving)} IST` : 'not set'}
            </div>
          </div>
        </Inline>
        <Chip kind="r">Full and final</Chip>
      </Inline>
      {f.lines.map(([label, v]) => (
        <DetailRow key={label} label={label.replace(' — ', ': ')} value={amount(v)} />
      ))}
      <DetailRow label={<b>Payable</b>} value={amount(f.total)} last />
      {f.yrs === null ? (
        <Banner tone="warning" className="mt-3" title="No joining date, so gratuity cannot be worked out">
          It is not zero: it is unknown. Set the joining date on the person’s page.
        </Banner>
      ) : f.yrs < 5 ? (
        <Note top={10}>{f.yrs.toFixed(1)} years served. Gratuity becomes payable at five, so none is due. This is the rule, not a rounding.</Note>
      ) : (
        <Note top={10}>{Math.floor(f.yrs)} completed years at fifteen days of last-drawn basic, which is what the Act provides.</Note>
      )}
    </Card>
  )
}
