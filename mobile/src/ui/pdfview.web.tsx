import { useEffect, useMemo, useRef } from 'react'
import { useTheme } from '@/theme'
import { pdfPage, type PdfEvent } from './pdfpage'

export function PdfView({ data, onEvent }: { data: string; onEvent: (e: PdfEvent) => void }) {
  const { c, dark } = useTheme()
  const frame = useRef<HTMLIFrameElement>(null)
  const html = useMemo(() => pdfPage(data, c.background, dark ? '#f4f4f2' : '#ffffff'), [data, c.background, dark])
  const handler = useRef(onEvent)
  useEffect(() => {
    handler.current = onEvent
  }, [onEvent])
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const m = (e.data as { pdfview?: PdfEvent } | null)?.pdfview
      if (m) handler.current(m)
    }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [])
  return <iframe ref={frame} title="Document" srcDoc={html} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, background: c.background }} />
}
