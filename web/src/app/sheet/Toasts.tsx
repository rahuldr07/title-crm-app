import { Btn } from '@/shared/ui/Button'
import { useUi } from '@/shared/ui/UiProvider'

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function Toasts() {
  const { toast } = useUi()
  const noop = () => undefined
  return (
    <>
      <Btn variant="outline" size="sm" onClick={() => toast('Saved the gallery.')}>
        Short toast
      </Btn>
      <Btn variant="outline" size="sm" onClick={() => toast({ title: 'Payment recorded', rec: 'INV-2026-0405', text: 'Applied in full.', action: { label: 'View', quiet: true, on: noop } })}>
        Record a payment
      </Btn>
      <Btn variant="outline" size="sm" onClick={() => toast({ title: 'Moved to Typing', rec: '4192033-2', text: 'Sneha N has it next.', action: { label: 'Undo', undo: true, on: noop } })}>
        Move to Typing (Undo)
      </Btn>
      <Btn
        variant="outline"
        size="sm"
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
        Generate payslips
      </Btn>
      <Btn variant="outline" size="sm" onClick={() => toast({ tone: 'warn', title: 'Bank file made with one gap', rec: 'JUL-2026', text: 'No IFSC on file for one person.' })}>
        Make the bank file
      </Btn>
      <Btn variant="outline" size="sm" onClick={() => toast({ tone: 'err', title: 'Could not save Cambria, PA', rec: 'County record', text: 'The connection dropped.', action: { label: 'Retry', on: noop }, link: { label: 'Details', on: noop } })}>
        Fail a save
      </Btn>
      <Btn variant="outline" size="sm" onClick={() => toast({ tone: 'mini', title: 'Copied', rec: '4192254-2' })}>
        Copy an order number
      </Btn>
      <Btn variant="outline" size="sm" onClick={() => Array.from({ length: 6 }, (_, i) => toast({ tone: 'info', title: `Notice ${i + 1}`, text: 'Part of a burst.' }))}>
        Send six at once
      </Btn>
    </>
  )
}
