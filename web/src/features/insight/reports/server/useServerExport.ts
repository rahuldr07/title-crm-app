import { useState } from 'react'
import { addExport, downloadedMessage, downloadExportFile, fetchExport, type ExportFormat, type ReportKind, type ReportWindow } from '@/domain/reports/reports.api'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { refusalOf } from '@/shared/lib/errors'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const POLLS = 60

export function useServerExport(): { busy: boolean; fault: string | null; run: (kind: ReportKind, format: ExportFormat, window: ReportWindow, title: string) => Promise<void> } {
  const [busy, setBusy] = useState(false)
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()

  const run = async (kind: ReportKind, format: ExportFormat, window: ReportWindow, title: string) => {
    const rec = `${title} · ${format.toUpperCase()}`
    const failed = (e: unknown) => ({ title: 'The export could not be made', rec, text: e instanceof Error ? e.message : 'Try again.' })
    setBusy(true)
    try {
      const queued = await addExport(kind, format, window).catch((e: unknown) => {
        if (refuse(refusalOf(e))) toast({ ...failed(e), tone: 'err' })
        return null
      })
      if (!queued) return
      await toast.promise(
        async () => {
          let out = queued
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
          loading: { title: 'Preparing the export', rec, text: 'The server is building the file.' },
          success: (message) => ({ title: 'Export downloaded', rec, text: message }),
          error: failed,
        },
      )
    } catch {
      return
    } finally {
      setBusy(false)
    }
  }

  return { busy, fault, run }
}
