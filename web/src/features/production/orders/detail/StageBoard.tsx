import type { County } from '@/data/types'
import { useCoverage } from '@/domain/counties/counties'
import type { OrderForm } from '@/domain/intake/searchForms'
import { useOrderChecks } from '@/domain/orders/orderChecks'
import { cn } from '@/shared/lib/cn'
import type { DocSet } from '@/shared/lib/docView'
import { Press } from '@/shared/ui/Button'
import { Card, CardBody } from '@/shared/ui/Card'
import { Checkbox } from '@/shared/ui/Controls'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { WebLink } from '@/shared/ui/WebLink'
import { Row, Tag, type Point } from './OrderDetails'
import { BOARD_STAGES, boardRows, type BoardStage } from './orderForm'

const HEAD: Record<BoardStage, readonly [string, string]> = {
  search: ['Search with', 'Click a value to copy it into the county website. A green tick shows the ones you have already used.'],
  typing: ['Type from', 'Spelled exactly as the client wrote it. Click a value to copy it into the report.'],
  qc: ['Check against the form', 'Go down the list. Each line lights up on the form. Tick it when the report matches.'],
}

export function StageBoard({
  orderId,
  form,
  set,
  stage,
  county,
  lit,
  onSee,
  onPoint,
}: {
  orderId: string
  form: OrderForm
  set: DocSet | null
  stage: BoardStage
  county: County | undefined
  lit: string | null
  onSee: (stage: BoardStage) => void
  onPoint: Point
}) {
  const { toast } = useUi()
  const { linkTypes } = useCoverage()
  const { used, ticked, use, tick } = useOrderChecks(orderId)
  const rows = boardRows(form, stage)
  const [title, sub] = HEAD[stage]
  const copy = (key: string, text: string) =>
    void navigator.clipboard.writeText(text).then(
      () => {
        use(key)
        toast({ title: 'Copied', rec: text, tone: 'mini' })
      },
      () => toast({ title: 'Could not copy', text: 'Your browser blocked the clipboard. Select the text and copy it by hand.', tone: 'err' }),
    )
  const done = rows.filter((r) => ticked.has(r.key)).length

  return (
    <Card id="board">
      <div className="tf-panel__head flex-wrap gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2>{title}</h2>
          <p className="m-0 text-13 text-ink2">
            {sub}
            {stage === 'qc' ? (
              <>
                {' '}
                <b aria-live="polite" className="font-semibold">
                  {done} of {rows.length} ticked.
                </b>
              </>
            ) : null}
          </p>
        </div>
        <Seg label="See as" value={stage} onChange={onSee} options={BOARD_STAGES} />
      </div>
      <CardBody>
        <div className="@container grid gap-0.5">
          {rows.map((r) =>
            stage === 'qc' ? (
              <Row key={r.key} t={r.target} lit={lit} onPoint={onPoint} className="grid-cols-[auto_minmax(0,1fr)] @min-[34rem]:grid-cols-[auto_minmax(0,1fr)_auto]">
                <Checkbox label={`${r.label}: ${r.values[0]?.text ?? 'Not given'}`} checked={ticked.has(r.key)} onChange={(e) => tick(r.key, e.target.checked)} />
                <span className="grid min-w-0">
                  <span className="text-13 text-ink2">{r.label}</span>
                  <span className="text-15 font-medium break-words">{r.values[0]?.text ?? 'Not given'}</span>
                </span>
                <Tag t={r.target} set={set} onPoint={onPoint} />
              </Row>
            ) : (
              <Row key={`${r.key}-${r.values[0]?.text ?? ''}`} t={r.target} lit={lit} onPoint={onPoint}>
                <span className="text-13 text-ink2">{r.label}</span>
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  {r.key === 'product' ? (
                    <span className="text-15 font-medium">{r.values[0]?.text}</span>
                  ) : (
                    r.values.map((v) => {
                      const key = `${r.key}:${v.text}`
                      const on = used.has(key)
                      return (
                        <Press
                          key={key}
                          label={`${on ? 'Used. Copy again' : 'Copy'}: ${v.text}${v.note ? `, ${v.note}` : ''}`}
                          className={cn('inline-flex min-h-(--touch-target) max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-ctl border bg-card px-2.5 py-1 text-left hover:border-primary', on ? 'border-success-solid' : 'border-border')}
                          onClick={() => copy(key, v.text)}
                        >
                          <span className="min-w-0 font-mono text-15 wrap-anywhere">{v.text}</span>
                          {v.note ? <span className="text-13 text-ink2">{v.note}</span> : null}
                          <span className={cn('text-13 font-medium', on ? 'text-success-text' : 'text-accent-text')}>{on ? '✓ Used' : 'Copy'}</span>
                        </Press>
                      )
                    })
                  )}
                  {r.key === 'county' && county
                    ? linkTypes.map((t) => {
                        const l = county.links[t.k]
                        return l?.u ? (
                          <WebLink key={t.k} address={l.u}>
                            {t.n}
                          </WebLink>
                        ) : null
                      })
                    : null}
                </span>
                <Tag t={r.target} set={set} onPoint={onPoint} />
              </Row>
            ),
          )}
        </div>
      </CardBody>
    </Card>
  )
}
