import type { WireImportReport } from './staff.api'

export const IMPORT_COLUMNS = 'name, email, joined_on (required), phone, departments, born_on, employee_code'

export function importSummary(r: Pick<WireImportReport, 'dry_run' | 'created' | 'errors' | 'rows' | 'header_errors'>): string {
  if (r.header_errors.length) return `The file header is wrong: ${r.header_errors.join(' ')}`
  const good = r.rows.filter((x) => x.ok).length
  if (r.dry_run) return r.errors ? `${good} of ${r.rows.length} rows are ready. ${r.errors} need fixing before anything is added.` : `${good} rows are ready to add.`
  return `${r.created} added${r.errors ? `, ${r.errors} skipped` : ''}.`
}

export const importProblems = (r: Pick<WireImportReport, 'rows'>): { line: number; text: string }[] =>
  r.rows.filter((x) => !x.ok).map((x) => ({ line: x.line, text: x.errors.join(' ') }))

export const mayCommit = (r: Pick<WireImportReport, 'errors' | 'header_errors' | 'rows'> | null): boolean =>
  !!r && r.errors === 0 && r.header_errors.length === 0 && r.rows.length > 0
