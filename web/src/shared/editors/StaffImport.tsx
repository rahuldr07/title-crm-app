import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Textarea } from '@/shared/ui/Controls'
import { Banner } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useStaffWrites, useStaffWritesPending } from '@/domain/people/useStaffServer'
import { staffRefusal } from '@/domain/people/staffBook'
import { IMPORT_COLUMNS, importProblems, importSummary, mayCommit } from '@/domain/people/importReport'
import type { WireImportReport } from '@/domain/people/staff.api'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function StaffImport({ onCancel, onDone }: { onCancel: () => void; onDone: (spec: ToastSpec) => void }) {
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const [csv, setCsv] = useState('')
  const [report, setReport] = useState<WireImportReport | null>(null)
  const [fault, setFault] = useState<string | null>(null)
  const refused = staffRefusal('manageStaff', 'Importing staff')

  const check = async () => {
    if (!csv.trim()) return setFault('Paste the file’s rows first.')
    setFault(null)
    const { error, value } = await writes.importCsv(csv, true)
    if (error || !value) return setFault(error ?? 'The server could not check the file.')
    setReport(value)
  }

  const commit = async () => {
    const { error, value } = await writes.importCsv(csv, false)
    if (error || !value) return setFault(error ?? 'The server could not add them.')
    setReport(value)
    if (value.errors === 0) onDone({ title: 'Staff imported', text: importSummary(value) })
  }

  return (
    <div>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      {refused ? (
        <Banner tone="info" margin="0 0 12px">
          {refused}
        </Banner>
      ) : null}
      <Note plain size="body">
        One person per row, with a header line. Columns: {IMPORT_COLUMNS}. Dates are YYYY-MM-DD and departments are separated by a semicolon. Paste the whole file, header line included. Nothing is added until the check is clean.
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
        <Banner tone={report.errors || report.header_errors.length ? 'danger' : 'success'} margin="12px 0 0">
          <div role="status">{importSummary(report)}</div>
          {importProblems(report)
            .slice(0, 12)
            .map((p) => (
              <div className="mt-1 text-small" key={p.line}>
                Line {p.line}: {p.text}
              </div>
            ))}
        </Banner>
      ) : null}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn variant="outline" {...blockedBy(refused)} busy={pending} onClick={() => void check()}>
          Check the file
        </Btn>
        <Btn {...blockedBy(refused, !report?.dry_run && 'Check the file first.', !mayCommit(report) && 'The check found problems. Fix the file and check it again.')} busy={pending} onClick={() => void commit()}>
          Add them
        </Btn>
      </FormActions>
    </div>
  )
}
