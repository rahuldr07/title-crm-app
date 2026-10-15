import { useState } from 'react'
import { addExport, downloadedMessage, downloadExportFile, fetchExport, type ExportFormat, type ReportKind } from '@/domain/reports/reports.api'
import { useUi } from '@/shared/ui/UiProvider'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function useServerExport(): { busy: boolean; run: (kind: ReportKind, format: ExportFormat) => Promise<void> } {
  const [busy, setBusy] = useState(false)
  const { toast } = useUi()

  const run = async (kind: ReportKind, format: ExportFormat) => {
    setBusy(true)
    try {
      let out = await addExport(kind, format)
      for (let i = 0; i < 60 && out.status === 'queued'; i++) {
        await sleep(1000)
        out = await fetchExport(out.id)
      }
      if (out.status === 'done') {
        const name = out.filename ?? `${kind}.${format}`
        await downloadExportFile(out.id, name)
        toast(downloadedMessage(name, out.note))
      } else if (out.status === 'failed') toast(out.error ?? 'The export failed. Try again.')
      else toast('The export is still being prepared. Try again in a minute.')
    } catch {
      toast('The export could not be made. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return { busy, run }
}
