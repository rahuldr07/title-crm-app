import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { Card, CardHead } from '@/shared/ui/Card'
import { Btn } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { inBar } from '@/shared/ui/style'
import { cursorOf, fetchSecurityLog, type Cursor } from '@/domain/auth/auth.api'
import { KIND_FILTERS, eventName, eventTone } from '@/domain/auth/security'
import { istInstant } from '@/shared/lib/ist'
import { AppError } from '@/shared/lib/errors'
import { FilterBar } from '@/shared/ui/FilterBar'

export function SecurityLog({ onError }: { onError: (error: unknown) => void }) {
  const [kind, setKind] = useState('')
  const [who, setWho] = useState('')
  const [pages, setPages] = useState<(Cursor | undefined)[]>([undefined])
  const at = pages[pages.length - 1]
  const { account } = useSession()
  const log = useQuery({
    queryKey: ['auth', 'log', account?.account_id, account?.tenant_id, kind, at?.before_id ?? 'first'],
    queryFn: () => fetchSecurityLog(kind ? { kind } : {}, at).catch((error: unknown) => {
      onError(error)
      throw error
    }),
  })
  const next = log.data ? cursorOf(log.data) : null
  const wanted = who.trim().toLowerCase()

  const rows: DataRow[] = (log.data?.events ?? [])
    .filter((e) => !wanted || `${e.account_name ?? ''} ${e.account_email ?? ''}`.toLowerCase().includes(wanted))
    .map((e) => ({
      id: e.id,
      c: [
        { v: istInstant(e.at), sort: e.at },
        { v: e.account_name ?? 'Unknown address', s: e.account_email ?? undefined, small: true },
        { v: eventName(e), tone: eventTone(e) },
        { v: e.device ?? 'Unknown' },
        { v: e.ip_address ?? 'Unknown', mono: true },
        { v: e.request_id ? `…${e.request_id.slice(-8)}` : '', mono: true, small: true, sort: e.request_id ?? '' },
      ],
    }))

  const refused = log.error instanceof AppError && log.error.status === 403

  return (
    <Card top={16}>
      <CardHead
        title="Company security log"
        actions={
          <>
            <Btn size="sm" variant="outline" disabled={pages.length < 2} why="You are on the first page." onClick={() => setPages((p) => p.slice(0, -1))}>
              Newer
            </Btn>
            <Btn size="sm" variant="outline" disabled={!next} why="This is the last page." onClick={() => next && setPages((p) => [...p, next])}>
              Older
            </Btn>
          </>
        }
      />
      <FilterBar className="mx-4 mt-3" search={{ label: 'Filter by name or email', value: who, onChange: setWho }} facets={<>
        <Select
          label="Event type"
          className={inBar}
          value={kind}
          options={KIND_FILTERS.map(([v, n]) => [v, n] as const)}
          onChange={(v) => {
            setKind(v)
            setPages([undefined])
          }}
        />
      </>} />
      <DataTable
        fill
        frame={false}
        loading={log.isPending}
        cols={[{ l: 'When (IST)', f: 1.1 }, { l: 'Person', f: 1.9 }, { l: 'What happened', f: 1.9 }, { l: 'Device', f: 1.2 }, { l: 'Address' }, { l: 'Request', f: 0.8 }]}
        rows={rows}
        emptyText={
          refused
            ? 'The company log needs the audit permission, held by administrators. Ask one to look for you.'
            : log.isError
              ? 'The log could not be read. Try again in a moment.'
              : 'No events match these filters.'
        }
      />
      <Note className="px-5 pb-4" top={12}>Kept 13 months. Quote the request id to support when you report something.</Note>
    </Card>
  )
}
