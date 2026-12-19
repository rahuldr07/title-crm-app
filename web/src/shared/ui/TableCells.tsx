import type { ReactNode } from 'react'
import type { ChipKind } from '@/data/types'
import { cn } from '@/shared/lib/cn'
import { toneText } from './style'
import { Avatar } from './Avatar'
import { Kpi, Kpis } from './Kpi'
import { Chip } from './Chip'
import { Empty } from './Banner'
import { Btn, Pill } from './Button'
import { SkeletonText } from './Skeleton'
import { useVariant } from '@/shared/lib/appearance'

export interface Cell {
  v?: ReactNode
  mono?: boolean
  id?: boolean
  s?: ReactNode
  bad?: boolean
  chip?: ChipKind
  raw?: ReactNode
  sort?: string | number | undefined
  tone?: 'ok' | 'warn' | 'bad' | 'gr' | undefined
  small?: boolean
  hidden?: boolean
  who?: string
}

const cellText = (x: Cell) => (
  <>
    {x.raw ? x.raw : x.chip ? <Chip kind={x.chip}>{x.v}</Chip> : <div className={cn(x.mono && 'font-mono tabular-nums', x.id && 'font-semibold whitespace-nowrap tabular-nums text-primary', x.small && 'text-13', x.tone && toneText[x.tone]) || undefined}>{x.v}</div>}
    {x.s ? <div className={cn('tf-cell-sub', x.bad && 'text-danger-text')}>{x.s}</div> : null}
  </>
)

function WhoCell({ x, who }: { x: Cell; who: string }) {
  return useVariant() === 'reference' ? (
    <div className="tf-cell-who">
      <span aria-hidden="true">
        <Avatar name={who} small />
      </span>
      <div>{cellText(x)}</div>
    </div>
  ) : (
    cellText(x)
  )
}

export const cellBody = (x: Cell) => (x.who ? <WhoCell x={x} who={x.who} /> : cellText(x))

const BAR = ['w-3/5', 'w-2/5', 'w-1/2', 'w-1/3']

export function SkeletonRows({ lead, ids }: { lead: number; ids: string[] }) {
  return Array.from({ length: 8 }, (_, r) => (
    <tr key={r}>
      {Array.from({ length: lead }, (_, n) => (
        <td key={`lead${n}`} />
      ))}
      {ids.map((id, n) => (
        <td key={id}>
          <SkeletonText className={BAR[(r + n) % BAR.length]} />
        </td>
      ))}
    </tr>
  ))
}

export function EmptyRow({ span, text, action, onClear, clearLabel }: { span: number; text: string; action?: ReactNode; onClear?: (() => void) | undefined; clearLabel: string }) {
  return (
    <tr className="tf-table__none">
      <td colSpan={span} style={{ position: 'static' }}>
        <Empty
          action={
            action ??
            (onClear ? (
              <Btn size="sm" variant="outline" onClick={onClear}>
                {clearLabel}
              </Btn>
            ) : undefined)
          }
        >
          {text}
        </Empty>
      </td>
    </tr>
  )
}

export function FootRow({ lead, scope, cells }: { lead: number; scope: boolean; cells: { id: string; cls: string | undefined; body: ReactNode }[] }) {
  return (
    <tfoot>
      <tr>
        {Array.from({ length: lead }, (_, n) => (
          <td key={`lead${n}`} />
        ))}
        {cells.map((c, n) => (
          <td className={cn(n > 0 && 'font-mono', c.cls)} key={c.id}>
            {c.body}
            {n === 0 && scope ? <span className="tf-foot__scope"> · all pages</span> : null}
          </td>
        ))}
      </tr>
    </tfoot>
  )
}

export function TileChips({ pills, active, onPick }: { pills: readonly { key: string; label: string; chip?: boolean }[]; active: string; onPick: (key: string) => void }) {
  const chips = pills.filter((p) => p.chip)
  return chips.length ? (
    <>
      {chips.map((p) => (
        <Pill key={p.key} on={p.key === active} onClick={() => onPick(p.key)}>
          {p.label}
        </Pill>
      ))}
    </>
  ) : null
}

export function ResetAnd({ label, onReset, children }: { label: string | undefined; onReset: (() => void) | undefined; children: ReactNode }) {
  return (
    <>
      {label && onReset ? (
        <Btn variant="outline" onClick={onReset}>
          {label}
        </Btn>
      ) : null}
      {children}
    </>
  )
}

export const NoHead = () => (
  <th scope="col" className="tf-table__no">
    S.No.
  </th>
)

export function PillTiles({ noun, pills, active, onPick }: { noun: string; pills: readonly { key: string; label: string; detail?: string; chip?: boolean; count?: number; urgent?: boolean; meaning?: 'ok' | 'warn' | 'bad' }[]; active: string; onPick: (key: string) => void }) {
  return (
    <Kpis label={`Show ${noun}`} style={{ marginBottom: 'var(--gap)' }}>
      {pills.filter((p) => !p.chip).map((p) => (
        <Kpi key={p.key} title={p.label} value={p.count ?? 0} detail={p.detail} tone={p.meaning ?? (p.urgent && p.count ? 'warn' : undefined)} pressed={p.key === active} onClick={() => onPick(p.key)} />
      ))}
    </Kpis>
  )
}
