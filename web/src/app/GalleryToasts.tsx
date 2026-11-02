import { Btn } from '@/shared/ui/Button'
import { useUi } from '@/shared/ui/UiProvider'

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function GalleryToasts() {
  const { toast } = useUi()
  const noop = () => undefined
  return (
    <>
      <Btn variant="outline" onClick={() => toast('Saved the gallery.')}>
        Toast
      </Btn>
      <Btn variant="outline" onClick={() => toast({ title: 'Payment recorded', rec: 'INV-2026-0405', text: 'Applied in full.', action: { label: 'View', quiet: true, on: noop } })}>
        Payment
      </Btn>
      <Btn variant="outline" onClick={() => toast({ title: 'Moved to Typing', rec: '4192033-2', text: 'Sneha N has it next.', action: { label: 'Undo', undo: true, on: noop } })}>
        Undo
      </Btn>
      <Btn
        variant="outline"
        onClick={() =>
          void toast.promise(
            async (progress) => {
              for (let i = 1; i <= 4; i++) {
                await later(900)
                progress(i / 4, `${i * 10} of 40`)
              }
              return 40
            },
            { loading: { title: 'Generating payslips', rec: '0 of 40', progress: 0 }, success: (n) => ({ title: 'Payslips ready', rec: `${n} people` }), error: () => ({ title: 'Failed' }) },
          )
        }
      >
        Progress
      </Btn>
      <Btn variant="outline" onClick={() => toast({ tone: 'warn', title: 'Bank file made with one gap', rec: 'JUL-2026', text: 'No IFSC on file for one person.' })}>
        Warn
      </Btn>
      <Btn variant="outline" onClick={() => toast({ tone: 'err', title: 'Could not save Cambria, PA', rec: 'County record', text: 'The connection dropped.', action: { label: 'Retry', on: noop }, link: { label: 'Details', on: noop } })}>
        Error
      </Btn>
      <Btn variant="outline" onClick={() => toast({ tone: 'mini', title: 'Copied', rec: '4192254-2' })}>
        Mini
      </Btn>
      <Btn variant="outline" onClick={() => Array.from({ length: 6 }, (_, i) => toast({ tone: 'info', title: `Notice ${i + 1}`, text: 'Part of a burst.' }))}>
        Burst
      </Btn>
    </>
  )
}
