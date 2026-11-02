import { useState } from 'react'
import { Card, CardHead } from '@/shared/ui/Card'
import { Btn } from '@/shared/ui/Button'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { usePrivacyScope, usePrivacyWrites, usePrivacyWritesPending, useDataRequests, useRetention, useRetentionRuns } from '@/domain/privacy/usePrivacy'
import { REQUEST_NAME, RETENTION_NAME, STATUS_NAME, retentionProblem } from '@/domain/privacy/privacy.text'
import { fetchExport, type RequestKindCode, type WireRetention } from '@/domain/privacy/privacy.api'
import { istInstant } from '@/domain/auth/security'
import { AppError } from '@/shared/lib/errors'

function Fault({ text }: { text: string | null }) {
  return text ? (
    <div role="alert">
      <Banner kind="d" icon="⚑" margin="0 0 12px">
        {text}
      </Banner>
    </div>
  ) : null
}

function RetentionRow({ row, busy, onSave }: { row: WireRetention; busy: boolean; onSave: (days: number) => Promise<string | null> }) {
  const [value, setValue] = useState(String(row.keep_days))
  const [fault, setFault] = useState<string | null>(null)
  const label = RETENTION_NAME[row.kind]
  const save = async () => {
    const problem = retentionProblem(value, row.minimum_days)
    if (problem) return setFault(problem)
    setFault(await onSave(Number(value)))
  }
  return (
    <div className="rw">
      <span>
        <b>{label}</b>
        <div className="s gr">
          Default {row.default_days} days, at least {row.minimum_days}. {row.enforced ? 'Cleared automatically.' : 'Not cleared automatically yet.'}
        </div>
        {fault ? <div className="s bad" role="alert">{fault}</div> : null}
      </span>
      <span className="flex gap-2 items-center">
        <Input label={`${label}, days to keep`} mono inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
        <Btn size="sm" variant="outline" busy={busy} disabled={value === String(row.keep_days)} why="This is already how long records are kept." onClick={() => void save()}>
          Save
        </Btn>
      </span>
    </div>
  )
}

function Retention() {
  const retention = useRetention()
  const runs = useRetentionRuns()
  const writes = usePrivacyWrites()
  const busy = usePrivacyWritesPending()
  const { toast } = useUi()
  const [fault, setFault] = useState<string | null>(null)

  const runRows: DataRow[] = (runs.data ?? []).map((r) => ({
    id: r.id,
    c: [
      { v: istInstant(r.started_at), sort: r.started_at },
      { v: Object.entries(r.counts).map(([k, n]) => `${k} ${String(n)}`).join(', ') || 'Nothing to clear', small: true },
      { v: r.truncated ? 'More remains' : 'Complete', tone: r.truncated ? 'warn' : 'ok' },
    ],
  }))

  return (
    <>
      <Card top={16}>
        <CardHead
          title="How long records are kept"
          actions={
            <Btn
              size="sm"
              variant="outline"
              busy={busy}
              onClick={() =>
                void writes.runNow().then((out) => {
                  setFault(out.error)
                  if (!out.error) toast('Clean-up started')
                })
              }
            >
              Run clean-up now
            </Btn>
          }
        />
        <div className="cb">
          <Fault text={fault} />
          {retention.isPending ? <Note>Loading retention settings.</Note> : null}
          {retention.isError ? <Note>The retention settings could not be read.</Note> : null}
          <div className="rows">
            {(retention.data ?? []).map((r) => (
              <RetentionRow
                key={`${r.kind}-${r.keep_days}`}
                row={r}
                busy={busy}
                onSave={async (days) => {
                  const out = await writes.retain(r.kind, days)
                  if (!out.error) toast(`${RETENTION_NAME[r.kind]} kept ${days} days`)
                  return out.error
                }}
              />
            ))}
          </div>
        </div>
      </Card>
      <Card top={16}>
        <CardHead title="Recent clean-ups" />
        <DataTable
          frame={false}
          loading={runs.isPending}
          cols={[{ l: 'Started (IST)' }, { l: 'Cleared', f: 2 }, { l: 'Result' }]}
          rows={runRows}
          emptyText="No clean-up has run yet."
        />
      </Card>
    </>
  )
}

function Requests({ manage }: { manage: boolean }) {
  const requests = useDataRequests()
  const writes = usePrivacyWrites()
  const busy = usePrivacyWritesPending()
  const { toast } = useUi()
  const [kind, setKind] = useState<RequestKindCode>('access')
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)

  const file = async () => {
    const out = await writes.file(kind, note.trim() || undefined)
    setFault(out.error)
    if (!out.error) {
      setNote('')
      toast('Request filed')
    }
  }

  const act = async (work: Promise<{ error: string | null }>, done: string) => {
    const out = await work
    setFault(out.error)
    if (!out.error) toast(done)
  }

  const download = async (id: string) => {
    try {
      const data = await fetchExport(id)
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `my-data-${id}.json`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setFault(e instanceof AppError ? e.message : 'The copy could not be fetched.')
    }
  }

  const rows: DataRow[] = (requests.data ?? []).map((r) => ({
    id: r.id,
    c: [
      { v: istInstant(r.filed_at), sort: r.filed_at },
      { v: REQUEST_NAME[r.kind], s: r.subject_name ?? undefined },
      { v: STATUS_NAME[r.status], tone: r.status === 'open' ? 'warn' : r.status === 'completed' ? 'ok' : 'gr' },
      { v: r.note ?? r.decision_note ?? '', small: true },
      {
        raw:
          r.status === 'open' ? (
            <span className="flex gap-2">
              {manage ? (
                <>
                  <Btn size="sm" busy={busy} aria-label={`Complete ${REQUEST_NAME[r.kind]}`} onClick={() => void act(writes.process(r.id, 'complete'), 'Request completed')}>
                    Complete
                  </Btn>
                  <Btn size="sm" variant="outline" busy={busy} aria-label={`Refuse ${REQUEST_NAME[r.kind]}`} onClick={() => void act(writes.process(r.id, 'refuse', 'Refused by an administrator'), 'Request refused')}>
                    Refuse
                  </Btn>
                </>
              ) : null}
              <Btn size="sm" variant="outline" busy={busy} aria-label={`Cancel ${REQUEST_NAME[r.kind]}`} onClick={() => void act(writes.cancel(r.id), 'Request cancelled')}>
                Cancel
              </Btn>
            </span>
          ) : r.status === 'completed' && r.kind === 'access' ? (
            <Btn size="sm" variant="outline" onClick={() => void download(r.id)}>
              Download copy
            </Btn>
          ) : null,
        sort: '',
      },
    ],
  }))

  return (
    <>
      <Card top={16}>
        <CardHead title="Ask about your data" />
        <div className="cb">
          <Fault text={fault} />
          <Note plain size="body">
            You can ask for a copy of what is held about you, ask for a correction, or ask for it to be erased. A company administrator answers.
          </Note>
          <div className="flex gap-3 flex-wrap items-end pt-3">
            <Select<RequestKindCode>
              label="What you are asking for"
              value={kind}
              onChange={setKind}
              options={(['access', 'correction', 'erasure'] as const).map((k) => [k, REQUEST_NAME[k]] as const)}
            />
            <Btn busy={busy} onClick={() => void file()}>
              File request
            </Btn>
          </div>
          <div className="pt-3">
            <Textarea label="Note for the administrator" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
      </Card>
      <Card top={16}>
        <CardHead title={manage ? 'Data requests in this company' : 'Your data requests'} />
        <DataTable
          frame={false}
          loading={requests.isPending}
          cols={[{ l: 'Filed (IST)' }, { l: 'Request', f: 1.6 }, { l: 'Status' }, { l: 'Note', f: 2 }, { l: '', sort: false }]}
          rows={rows}
          emptyText={requests.isError ? 'Requests could not be read.' : 'No requests yet.'}
        />
      </Card>
    </>
  )
}

export function PrivacyPanel() {
  const { mayFile, mayManage } = usePrivacyScope()
  return (
    <>
      {mayFile || mayManage ? <Requests manage={mayManage} /> : null}
      {mayManage ? <Retention /> : null}
    </>
  )
}
