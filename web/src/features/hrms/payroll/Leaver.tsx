import { useStageName } from '@/domain/company/naming'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DetailRow } from '@/shared/ui/DetailList'
import { settlement } from '@/domain/payroll/settlement'
import { inr } from '@/domain/company/money'
import { fmtDate, fmtUsDate } from '@/shared/lib/format'
import type { Person } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'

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
              {p.dep.map(stageName).join(', ')} · joined {p.doj ? `${fmtUsDate(p.doj)} IST` : '—'} · last day{' '}
              {p.leaving ? `${fmtDate(p.leaving)} IST` : '—'}
            </div>
          </div>
        </Inline>
        <Chip kind="r">Full and final</Chip>
      </Inline>
      {f.lines.map(([label, v]) => (
        <DetailRow
          key={label}
          label={label}
          value={
            <b className={`font-mono tabular-nums ${v < 0 ? 'text-warning-text' : ''}`}>
              {v < 0 ? '−' : ''}
              {inr(Math.abs(v))}
            </b>
          }
        />
      ))}
      <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0 text-base">
        <b>Payable</b>
        <b className="font-mono tabular-nums text-success-text">{inr(f.total)}</b>
      </Inline>
      {f.yrs === null ? (
        <Banner tone="danger" className="mt-3"><b>No joining date, so gratuity cannot be worked out.</b> It is not zero — it is unknown,
            which is worse.</Banner>
      ) : f.yrs < 5 ? (
        <Note top={10}>
          {f.yrs.toFixed(1)} years served. Gratuity becomes payable at five, so none is due — this is the
          rule, not a rounding.
        </Note>
      ) : (
        <Note top={10}>
          {Math.floor(f.yrs)} completed years at fifteen days of last-drawn basic, which is what the Act
          provides.
        </Note>
      )}
    </Card>
  )
}
