import { useState } from 'react'
import { useCoverage } from '@/domain/counties/counties'
import { useOrders } from '@/domain/orders/orders'
import { useStepUp } from '@/shared/editors/StepUp'
import { money } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { useConfirm } from '@/shared/ui/Confirm'
import { KeyValues } from '@/shared/ui/DetailList'
import { FixLink } from '@/shared/ui/FixLink'
import { Peek } from '@/shared/ui/Peek'
import { RowActions } from '@/shared/ui/RowActions'
import { Tip } from '@/shared/ui/Tip'
import { Status } from '@/shared/ui/Chip'
import { useUi } from '@/shared/ui/UiProvider'
import { Col, Row, Section } from './Frame'
import { Toasts } from './Toasts'

const noop = () => undefined

export function Overlays() {
  const ask = useConfirm()
  const stepUp = useStepUp()
  const { openModal, closeModal, toast } = useUi()
  const { counties, linkTypes } = useCoverage()
  const county = counties[0]
  const type = linkTypes[0]
  const order = useOrders().find((o) => !o.done)
  const [peeking, setPeeking] = useState(false)
  return (
    <Section id="overlays" n="12" title="Overlays" intro="Whatever can be undone is done at once with an Undo toast. A dialog is kept for a check, an override and a loss; a sheet shows a record without leaving the list. Open each one: they are live." bare>
      <Row>
        <Col label="Row actions: a refused action stays, with its reason">
          <RowActions name="Shelby, TN" actions={[{ label: 'Edit', onSelect: noop }, { label: 'Move up', refused: 'Shelby, TN is already first.', onSelect: noop }, { label: 'Remove', danger: true, onSelect: noop }]} />
        </Col>
        <Col label="A menu in groups, each choice with its hint">
          <RowActions
            name="order 4192254-2"
            trigger={<Btn variant="outline">Move to…</Btn>}
            actions={[
              { group: 'Waiting', label: 'Doc Req', hint: 'A document is missing or cannot be read', onSelect: noop },
              { group: 'Waiting', label: 'Fee Approval', refused: 'Add the charge first; it sends the order here.', onSelect: noop },
              { group: 'Back', label: 'Search', hint: 'Sathya Moorthy gets it again', onSelect: noop },
              { group: 'Close it', label: 'Cancel the order', danger: true, onSelect: noop },
            ]}
          />
        </Col>
        <Col label="Tip: hover or focus">
          <Tip text="MGR × LIEN is 24h · received 08/02 5:30 PM ET">
            <span tabIndex={0} className="gal-small">
              Due in 3 h
            </span>
          </Tip>
        </Col>
        <Col label="Cut-short text and an icon-only control tip themselves">
          <span tabIndex={0} className="block w-40 truncate text-sm">
            1204 Oak Lane, Wilmington, DE 19803, New Castle County
          </span>
        </Col>
      </Row>
      <span className="gal-label">Confirm: a check, an override with its reason, a loss typed to confirm, blocked, and stacked over a form</span>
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
          onClick={() =>
            ask({
              intent: 'check',
              title: 'Issue 3 invoices for October?',
              body: 'Each gets its number now. After that a change is a credit note.',
              blocked: 'Meridian Lending has no billing address. Add it on the client first.',
              confirm: 'Issue all 3',
              cancel: 'Cancel',
              onConfirm: noop,
            })
          }
        >
          Blocked: issue invoices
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
      </Row>
      <span className="gal-label">A form dialog, and the peek sheet</span>
      <Row>
        {county && type ? (
          <Btn
            variant="outline"
            onClick={() =>
              openModal({
                title: `${type.n} link — ${county.n}, ${county.st}`,
                body: (
                  <FixLink
                    county={county}
                    type={type}
                    onCancel={closeModal}
                    onDone={(spec) => {
                      closeModal()
                      toast(spec)
                    }}
                  />
                ),
              })
            }
          >
            Fix a county link
          </Btn>
        ) : null}
        <Btn variant="outline" onClick={() => setPeeking(true)}>
          Open the peek sheet
        </Btn>
      </Row>
      <span className="gal-label">Toasts: each tone, Undo, a link, progress and a burst. Fire some, then hover the stack</span>
      <Row>
        <Toasts />
      </Row>
      {order ? (
        <Peek
          open={peeking}
          onOpenChange={setPeeking}
          eyebrow="Order"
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
