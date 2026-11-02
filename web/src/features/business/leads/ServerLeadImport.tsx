import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useLeadWrites, useLeadWritesPending } from '@/domain/leads/useLeadsServer'
import { IMPORT_COLUMNS, mayCommitImport, problemLine, reportText } from '@/domain/leads/leads.map'
import type { WireImportReport } from '@/domain/leads/leads.api'
import { blockedBy } from '@/shared/lib/buttonProps'

export function LeadImport({ onCancel, onDone }: { onCancel: () => void; onDone: (message: string) => void }) {
  const writes = useLeadWrites()
  const busy = useLeadWritesPending()
  const [csv, setCsv] = useState('')
  const [report, setReport] = useState<WireImportReport | null>(null)
  const [fault, setFault] = useState<string | null>(null)

  const check = async () => {
    if (!csv.trim()) return setFault('Paste the file’s rows first.')
    setFault(null)
    const out = await writes.importCsv(csv, true)
    if (out.error || !out.value) return setFault(out.error ?? 'The server could not check the file.')
    setReport(out.value)
  }

  const commit = async () => {
    const out = await writes.importCsv(csv, false)
    if (out.error || !out.value) return setFault(out.error ?? 'The server could not add them.')
    setReport(out.value)
    onDone(reportText(out.value))
  }

  return (
    <div>
      {fault ? (
        <div role="alert">
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Note plain size="body">
        Paste the whole file, header line included. Columns: {IMPORT_COLUMNS}. Nothing is added until the check is clean.
      </Note>
      <Fields>
        <Field label="Rows" wide>
          <Textarea
            field
            label="Rows"
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value)
              setReport(null)
            }}
          />
        </Field>
      </Fields>
      {report ? (
        <Banner kind={report.problems.length ? 'd' : 'v'} icon={report.problems.length ? '⚑' : '✓'} margin="12px 0 0">
          <div role="status">{reportText(report)}</div>
          {report.problems.slice(0, 12).map((p) => (
            <div className="bs" key={p.row}>
              {problemLine(p)}
            </div>
          ))}
        </Banner>
      ) : null}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn variant="outline" busy={busy} onClick={() => void check()}>
          Check the file
        </Btn>
        <Btn busy={busy} {...blockedBy(!mayCommitImport(report) && 'Check the file first. It can be imported only when the check finds no problems.')} onClick={() => void commit()}>
          Add them
        </Btn>
      </FormActions>
    </div>
  )
}
