import { useState } from 'react'
import { useOrders } from '@/domain/orders/orders'
import { useStepUp } from '@/shared/editors/StepUp'
import { money } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { Status } from '@/shared/ui/Chip'
import { useUi } from '@/shared/ui/UiProvider'
import { Row, Section } from './Frame'
import { Toasts } from './Toasts'

export function Dialogs() {
  const ask = useConfirm()
  const stepUp = useStepUp()
  const { openModal, toast } = useUi()
  const order = useOrders().find((o) => !o.done)
  const [peeking, setPeeking] = useState(false)
  return (
    <Section id="dialogs" n="12" title="Dialogs and sheets" intro="A dialog asks one question that has consequences. A sheet shows a record without leaving the list. Open each one: they are live." bare>
      <Row>
        <Btn
          variant="outline"
          onClick={() =>
            ask({
              intent: 'override',
              title: 'Damodaran M is at their target',
              body: 'They have done 34 of a 34 target today, so this order puts them over it.',
              reason: { label: 'Why Damodaran M takes this Search', placeholder: 'For example: only they have worked Cambria this week' },
              confirm: 'Give it to Damodaran M',
              cancel: 'Pick someone else',
              onConfirm: () => toast('Placed'),
            })
          }
        >
          Override a target
        </Btn>
        <Btn
          variant="outline"
          onClick={() =>
            ask({
              intent: 'check',
              title: 'Approve July payroll?',
              body: 'The month closes to edits. This is logged against your name.',
              confirm: 'Approve payroll',
              cancel: 'Cancel',
              onConfirm: () => toast('Approved'),
            })
          }
        >
          Approve payroll
        </Btn>
        <Btn
          variant="destructive"
          onClick={() =>
            ask({
              intent: 'loss',
              title: `Cancel order ${order?.id ?? ''}?`,
              body: 'The client is told it is canceled, and it leaves every queue. This can’t be undone.',
              facts: [
                ['Client', order?.cl ?? ''],
                ['Fee', `${money(order?.fee ?? 0)}, not billed`],
                ['Work done', 'none, Search not started'],
              ],
              typeToConfirm: order?.id ?? '',
              confirm: 'Cancel the order',
              cancel: 'Keep the order',
              onConfirm: () => toast('Canceled'),
            })
          }
        >
          Cancel an order
        </Btn>
        <Btn
          variant="outline"
          onClick={() => {
            openModal({ title: 'Edit a department', body: <p>The form stays open under the confirm.</p> })
            ask({
              intent: 'loss',
              title: 'Remove Search?',
              body: 'Nobody belongs to it.',
              confirm: 'Remove Search',
              cancel: 'Keep it',
              onConfirm: async () => {
                await stepUp.confirm('Removing a department takes it off everyone who belongs to it.', 'Remove the department')
              },
            })
          }}
        >
          Stacked: confirm over a form
        </Btn>
        <Btn variant="outline" onClick={() => setPeeking(true)}>
          Open the peek sheet
        </Btn>
      </Row>
      {order ? (
        <Peek
          open={peeking}
          onOpenChange={setPeeking}
          eyebrow="Order · peek"
          title={order.prop}
          sub={`${order.id} · ${order.cl} · ${order.pr} · ${order.co}`}
          actions={
            <Btn size="sm" onClick={() => setPeeking(false)}>
              Open the order
            </Btn>
          }
        >
          <KeyValues
            rows={[
              ['Stage', <Status code={order.stt} />],
              ['Client', order.cl],
              ['Product', order.pr],
            ]}
          />
        </Peek>
      ) : null}
    </Section>
  )
}

export function ToastsSection() {
  return (
    <Section id="toasts" n="13" title="Toasts" intro="The Ink toast: deep navy in both themes, so it never looks like page content. Fire some, then hover the stack.">
      <Row>
        <Toasts />
      </Row>
    </Section>
  )
}
