import { useState } from 'react'
import { addExport, downloadedMessage, downloadExportFile, fetchExport, type ExportFormat, type ReportKind, type ReportWindow } from '@/domain/reports/reports.api'
import { useUi } from '@/shared/ui/UiProvider'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const POLLS = 60

export function useServerExport(): { busy: boolean; run: (kind: ReportKind, format: ExportFormat, window: ReportWindow, title: string) => Promise<void> } {
  const [busy, setBusy] = useState(false)
  const { toast } = useUi()

  const run = async (kind: ReportKind, format: ExportFormat, window: ReportWindow, title: string) => {
    setBusy(true)
    try {
      await toast.promise(
        async () => {
          let out = await addExport(kind, format, window)
          for (let i = 0; i < POLLS && out.status === 'queued'; i++) {
            await sleep(1000)
            out = await fetchExport(out.id)
          }
          if (out.status === 'failed') throw new Error(out.error ?? 'The export failed. Try again.')
          if (out.status !== 'done') throw new Error('The export is still being prepared. Try again in a minute.')
          const name = out.filename ?? `${kind}.${format}`
          await downloadExportFile(out.id, name)
          return downloadedMessage(name, out.note)
        },
        {
          loading: { title: 'Preparing the export', rec: `${title} · ${format.toUpperCase()}`, text: 'The server is building the file.' },
          success: (message) => ({ title: 'Export downloaded', rec: `${title} · ${format.toUpperCase()}`, text: message }),
          error: (e) => ({ title: 'The export could not be made', rec: `${title} · ${format.toUpperCase()}`, text: e instanceof Error ? e.message : 'Try again.' }),
        },
      )
    } catch {
      return
    } finally {
      setBusy(false)
    }
  }

  return { busy, run }
}
