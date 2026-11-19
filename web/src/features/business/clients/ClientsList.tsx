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
import { Seg } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { filterSummary } from '@/shared/lib/filterSummary'
import { fmtDate, money } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { log } from '@/shared/lib/log'
import { toneText } from '@/shared/ui/style'
import { useSession } from '@/domain/auth/SessionProvider'
import { CLIENT_VIEWS, clientsCsv, inView, lastText, matches, stageChip, viewOf, type ClientRow } from './clientRows'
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

  const setView = (next: string) => go({ to: '/clients', search: next === 'all' ? {} : { view: next }, replace: true })
  const views = CLIENT_VIEWS.filter(([k]) => source.board || (k !== 'prospects' && k !== 'follow')).map(([key, label, said]) => ({
    key,
    label,
    said,
    count: rows.filter((r) => inView(r, key)).length,
    ...(key === 'follow' ? { urgent: true } : {}),
  }))
  const shown = view === 'prospects' && !source.board ? 'all' : view

  const addProspect = () =>
    openModal({
      title: 'Add a prospect',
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

  const table: DataRow[] = rows.filter((r) => inView(r, shown)).map((r) => ({
    id: r.key,
    k: CLIENT_VIEWS.filter(([k]) => inView(r, k)).map(([k]) => k),
    onClick: () => go(r.to),
    label: `Open ${r.name}`,
    search: r.search,
    c: [
      { v: <b>{r.name}</b>, sort: r.name, s: r.sub },
      { v: r.stage, chip: stageChip(r) },
      { v: r.owner ?? '—' },
      ...(priced ? [{ v: r.value === null ? '—' : money(r.value), mono: true, sort: r.value ?? -1 }] : []),
      r.last ? { v: <span className="tabular-nums">{fmtDate(r.last)}</span>, sort: +r.last, s: <span className={r.tone && r.tone !== 'ok' ? toneText[r.tone] : undefined}>{lastText(r.last, today)}</span> } : { v: '—' },
    ],
  }))

  const boardRows = (source.board?.rows ?? []).filter((r) => !query.trim() || r.search.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <>
      <PageHead
        title="Clients"
        sub="Everyone you work for and everyone you are talking to. A prospect becomes a client on the same record when you win it."
        actions={
          <Btn {...blockedBy(source.adding.refused)} onClick={addProspect}>
            Add prospect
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
            search={{ label: 'Search name, code or contact', value: query, onChange: setQuery }}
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
        <DataTable
          fill
          mobile="cards"
          noun="records"
          min={priced ? 900 : 780}
          search="Search name, code or contact"
          query={query}
          onQuery={setQuery}
          pills={views}
          activePill={shown}
          onPill={setView}
          facets={seg}
          cols={[
            { l: 'Name', w: 260, f: 1.4, card: 'primary' },
            { l: 'Stage', w: 130, card: 'secondary' },
            { l: 'Looked after by', w: 170, hideBelow: 'md', card: 'secondary' },
            ...(priced ? [{ l: 'Worth a year', w: 130, num: true, hideBelow: 'md', card: 'hide' } as const] : []),
            { l: 'Last contact', w: 160, card: 'secondary' },
          ]}
          rows={table}
          emptyText={EMPTY}
        />
      )}
    </>
  )
}
