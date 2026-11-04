import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useUi } from '@/shared/ui/UiProvider'
import type { Invoice } from '@/data/types'
import { InvoiceForm } from './InvoiceForm'
import { PaymentForm } from './PaymentForm'
import { SendInvoice } from './SendInvoice'

export function useInvoiceActions(onClient: (name: string) => void) {
  const { toast, openModal, closeModal } = useUi()
  const done = (spec: ToastSpec) => {
    closeModal()
    toast(spec)
  }
  return {
    newInvoice: (client: string) =>
      openModal({ title: 'New invoice', body: <InvoiceForm client={client} onCancel={closeModal} onDone={done} /> }),
    send: (i: Invoice) =>
      openModal({
        title: `Send ${i.id} to ${i.cl}`,
        body: (
          <SendInvoice
            invoice={i}
            onCancel={closeModal}
            onClient={() => {
              closeModal()
              onClient(i.cl)
            }}
            onDone={done}
          />
        ),
      }),
    takePayment: (i: Invoice, view?: () => void) =>
      openModal({
        title: `Record a payment on ${i.id}`,
        body: (
          <PaymentForm
            invoice={i}
            onCancel={closeModal}
            onDone={(spec) => done(view ? { ...spec, action: { label: 'View', quiet: true, on: view } } : spec)}
          />
        ),
      }),
  }
}
