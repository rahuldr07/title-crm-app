import { describe, expect, it } from 'vitest'
import { downloadedMessage, ExportOut } from '@/domain/reports/reports.api'

const wire = { id: 'x', kind: 'aging', status: 'done', format: 'csv', error: null, filename: 'a.csv' }

describe('export wire shape', () => {
  it('keeps the fallback note', () => {
    const note = 'Spreadsheet files are not available on this server, so this is a CSV file.'
    const out = ExportOut.parse({ ...wire, note })
    expect(out.note).toBe(note)
    expect(downloadedMessage('a.csv', out.note)).toContain('CSV file')
  })

  it('says nothing extra without a note', () => {
    expect(downloadedMessage('a.csv', ExportOut.parse({ ...wire, note: null }).note)).toBe('a.csv downloaded')
  })
})
