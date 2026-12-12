import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Empty } from '@/shared/ui/Banner'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { FilterBar } from '@/shared/ui/FilterBar'
import { PageHead } from '@/shared/ui/PageHead'
import { QuickViews } from '@/shared/ui/QuickViews'
import type { RowAction } from '@/shared/ui/RowActions'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { filterSummary } from '@/shared/lib/filterSummary'
import { fmtDate, money } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { log } from '@/shared/lib/log'
import { toneText } from '@/shared/ui/style'
import { useSession } from '@/domain/auth/SessionProvider'
import { useVariant } from '@/shared/lib/appearance'
import { CLIENT_VIEWS, clientNow, clientsCsv, inView, lastText, matches, stageChip, viewOf, VIEW_NOTES, type ClientRow } from './clientRows'
import type { Cell } from '@/shared/ui/TableCells'
import type { Col } from '@/shared/ui/tableModel'
import { ProspectBoard, type LeadMoves, type LeadRow } from './LeadsView'
import type { ProspectFormProps } from './ProspectForm'

export interface ClientsSource {
  rows: ClientRow[]
  board: { rows: LeadRow[]; stages: readonly (readonly [string, string])[]; moves: LeadMoves; priced: boolean } | null
  priced: boolean
  adding: { refused: string | null; form: (p: ProspectFormProps) => ReactNode }
  more: RowAction[]
  above?: ReactNode
}

const EMPTY = 'No client or prospect matches. Clear the filters, or add a prospect.'

export function ClientsList({ source }: { source: ClientsSource }) {
  const go = useGo()
  const navigate = useNavigate()
  const { can } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const { view: asked, part, add } = useSearch({ from: '/clients' })
  const { view, board } = viewOf(asked, part)
  const [query, setQuery] = useState('')
  const { rows, priced } = source
  const today = now()
  const reference = useVariant() === 'reference'

  const setView = (next: string) => go({ to: '/clients', search: next === 'all' ? {} : { view: next }, replace: true })
  const shown = view === 'prospects' && !source.board ? 'all' : view
  const views = CLIENT_VIEWS.filter(([k]) => source.board || (k !== 'prospects' && k !== 'follow' && k !== 'lost'))
    .map(([key, label, said]) => ({
      key,
      label: !reference && key === 'all' ? 'All' : label,
      said,
      detail: VIEW_NOTES[key],
      count: rows.filter((r) => inView(r, key)).length,
      ...(key === 'follow' ? { urgent: true, meaning: 'warn' as const } : key === 'lost' ? { meaning: 'bad' as const } : key === 'clients' ? { meaning: 'ok' as const } : {}),
    }))
    .filter((v) => v.key === 'all' || v.count || v.key === shown)

  const addProspect = () =>
    openModal({
      title: 'Add a prospect',
      ...(reference ? { size: 'lg' as const } : {}),
      body: source.adding.form({
        onCancel: closeModal,
        onAdded: (id, name) => {
          closeModal()
          toast({ title: `${name} added as a prospect`, rec: name, action: { label: 'Open', on: () => go({ to: '/clients/prospects/$leadId', params: { leadId: id } }) } })
        },
      }),
    })
  const adding = useRef(false)
  const openAdd = useRef(addProspect)
  useEffect(() => {
    openAdd.current = addProspect
  })
  useEffect(() => {
    if (add !== 'prospect' || adding.current) return
    adding.current = true
    navigate({ to: '/clients', search: (s: Record<string, unknown>) => ({ ...s, add: undefined }), replace: true })
      .then(() => {
        if (!source.adding.refused) openAdd.current()
      })
      .catch((error: unknown) => log.error('Navigation failed', error))
      .finally(() => {
        adding.current = false
      })
  }, [add, navigate, source.adding.refused])

  const exportShown = () => {
    const out = downloadCSV(csvName('clients'), clientsCsv(rows.filter((r) => inView(r, shown) && matches(r, query)), priced))
    toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} rows` })
  }

  const seg = source.board && view === 'prospects' ? (
    <Seg label="Show as" value={board ? 'board' : 'list'} onChange={(v) => setView(v === 'board' ? 'board' : 'prospects')} options={[['list', 'List'], ['board', 'Board']]} />
  ) : undefined

  const kind = shown === 'clients' || shown === 'inactive' ? 'client' : shown === 'all' ? 'all' : 'prospect'
  const listed = rows.filter((r) => inView(r, shown))
  const facts = listed.flatMap((r) => (r.facts ? [r.facts] : []))
  const has = { open: facts.some((f) => f.open !== null), owed: priced && facts.some((f) => f.owed !== null), last: facts.some((f) => f.lastOrder) }
  const when = (d: Date | null, tone?: ClientRow['tone']): Cell =>
    d ? { v: <span className="tabular-nums">{fmtDate(d)}</span>, sort: +d, s: <span className={tone && tone !== 'ok' ? toneText[tone] : undefined}>{lastText(d, today)}</span> } : { v: '' }
  const name = (r: ClientRow): Cell => ({ v: <b>{r.name}</b>, sort: r.name, s: r.sub, ...(reference ? { who: r.name } : {}) })
  const stage = (r: ClientRow): Cell => ({ v: r.stage, chip: stageChip(r) })
  const layout: { cols: Col[]; cells: (r: ClientRow) => Cell[] } =
    kind === 'client'
      ? {
          cols: [
            { l: 'Name', w: 240, f: 1.4, card: 'primary' },
            ...(has.open ? [{ l: 'Open orders', w: 120, num: true, card: 'secondary' } as const] : []),
            ...(has.owed ? [{ l: 'Still owed', w: 130, num: true, card: 'secondary' } as const, { l: 'Late', w: 170, num: true, card: 'secondary' } as const] : []),
            ...(has.last ? [{ l: 'Last order', w: 150, card: 'secondary' } as const] : []),
          ],
          cells: (r) => {
            const f = r.facts
            return [
              name(r),
              ...(has.open ? [{ v: f?.open ?? '', mono: true, sort: f?.open ?? -1 }] : []),
              ...(has.owed
                ? [
                    { v: f?.owed ? money(f.owed) : '', mono: true, sort: f?.owed ?? 0 },
                    f?.late ? { v: <span className="text-danger-text">{money(f.late.amount)}</span>, mono: true, sort: f.late.days, s: `oldest ${f.late.days} days late` } : { v: '', sort: 0 },
                  ]
                : []),
              ...(has.last ? [when(f?.lastOrder ?? null)] : []),
            ]
          },
        }
      : kind === 'prospect'
        ? {
            cols: [
              { l: 'Name', w: reference ? 220 : 260, f: 1.4, card: 'primary' },
              { l: 'Stage', w: 130, card: 'secondary' },
              { l: 'Looked after by', w: reference ? 150 : 170, hideBelow: 'md', card: 'secondary' },
              ...(priced ? [{ l: 'Worth a year', w: reference ? 120 : 130, num: true, hideBelow: 'md', card: 'hide' } as const] : []),
              { l: 'Last contact', w: reference ? 140 : 160, card: 'secondary' },
            ],
            cells: (r) => [name(r), stage(r), { v: r.owner ?? '' }, ...(priced ? [{ v: r.value === null ? '' : money(r.value), mono: true, sort: r.value ?? -1 }] : []), when(r.last, r.tone)],
          }
        : {
            cols: [
              { l: 'Name', w: 260, f: 1.4, card: 'primary' },
              { l: 'Stage', w: 130, card: 'secondary' },
              { l: reference ? 'Current status' : 'Now', w: 300, f: 1, card: 'secondary' },
            ],
            cells: (r) => [
              name(r),
              stage(r),
              r.kind === 'client'
                ? { v: clientNow(r.facts, priced), ...(r.facts?.late && priced ? { s: <span className="text-danger-text">oldest {r.facts.late.days} days late</span> } : {}) }
                : { v: r.owner ? `With ${r.owner}` : 'Nobody looks after it', ...(r.last ? { s: <span className={r.tone && r.tone !== 'ok' ? toneText[r.tone] : undefined}>Last contact {lastText(r.last, today)}</span> } : {}) },
            ],
          }

  const table: DataRow[] = listed.map((r) => ({
    id: r.key,
    k: CLIENT_VIEWS.filter(([k]) => inView(r, k)).map(([k]) => k),
    onClick: () => go(r.to),
    label: `Open ${r.name}`,
    search: r.search,
    c: layout.cells(r),
  }))

  const boardRows = (source.board?.rows ?? []).filter((r) => !query.trim() || r.search.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <>
      <PageHead
        title="Clients"
        sub={reference ? 'Everyone you work for and everyone you are talking to.' : 'Everyone you work for and everyone you are talking to. A prospect becomes a client on the same record when you win it.'}
        actions={
          <Btn {...blockedBy(source.adding.refused)} onClick={addProspect}>
            {reference ? '＋ Add prospect' : 'Add prospect'}
          </Btn>
        }
        more={[
          ...source.more,
          { label: 'Export what is shown', onSelect: exportShown },
          ...(can('people') ? [{ label: 'Products and standard prices', onSelect: () => go({ to: '/settings/$section', params: { section: 'products' } }) }] : []),
        ]}
      />
      {source.above}
      {board && source.board ? (
        <div className="tf-fill">
          <FilterBar
            search={{ label: 'Search clients', value: query, onChange: setQuery }}
            views={<QuickViews views={views} active="prospects" onPick={setView} />}
            facets={seg}
            summary={filterSummary(boardRows.length, source.board.rows.length, 'prospects', [])}
            onClear={query ? () => setQuery('') : undefined}
          />
          {boardRows.length || !query ? (
            <ProspectBoard rows={boardRows} stages={source.board.stages} priced={source.board.priced} moves={source.board.moves} />
          ) : (
            <Empty>{EMPTY}</Empty>
          )}
        </div>
      ) : (
        <DataTable fill
          mobile="cards"
          noun="records"
          min={kind === 'all' ? 690 : priced && !reference ? 900 : 780}
          search="Search clients"
          query={query}
          onQuery={setQuery}
          pills={views}
          tiles
          reset="Reset filters"
          activePill={shown}
          onPill={setView}
          facets={seg}
          cols={layout.cols}
          rows={table}
          emptyText={EMPTY}
        />
      )}
    </>
  )
}
