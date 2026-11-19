import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { CopyButton } from '@/shared/ui/CopyButton'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtDate } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderPage, useOrderPageWrites } from '@/domain/orders/useOrderPage'
import type { OrderEdit, WireOrderDetail } from '@/domain/orders/orders.api'
import type { ServerOrder } from '@/data/types'
import { orderEditSchema } from './orderEditSchema'
import { editOf, valuesOf } from './orderEdit'

function EditForm({ detail, onCancel, onSave }: { detail: WireOrderDetail; onCancel: () => void; onSave: (edit: OrderEdit) => Promise<string | null> }) {
  const before = valuesOf(detail)
  const form = useZodForm(orderEditSchema, before)
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      onSubmit={(v) => {
        const edit = editOf(before, v)
        if (!Object.keys(edit).length) return alert.fail('Nothing was changed.')
        void onSave(edit).then((refused) => refused && alert.fail(refused))
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="Client file number" name="file">
          <Input field mono />
        </Field>
        <Field label="Parcel ID" name="parcel">
          <Input field mono />
        </Field>
        <Field label="Street" name="street" wide>
          <Input field />
        </Field>
        <Field label="City" name="city">
          <Input field />
        </Field>
        <Field label="State" name="state">
          <Input field mono />
        </Field>
        <Field label="ZIP" name="zip">
          <Input field mono />
        </Field>
        <Field label="Effective date" name="effective">
          <Input field mono type="date" />
        </Field>
        <Field label="Buyers" name="buyers" hint="One name a line.">
          <Textarea field label="Buyers" rows={3} />
        </Field>
        <Field label="Sellers" name="sellers" hint="One name a line.">
          <Textarea field label="Sellers" rows={3} />
        </Field>
        <Field label="Instructions" name="instructions" wide>
          <Textarea field label="Instructions" rows={3} />
        </Field>
      </Fields>
      <Note top={8}>A field left empty keeps what the order already has.</Note>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Save details</Btn>
      </FormActions>
    </Form>
  )
}

const dayText = (iso: string | null): string => {
  if (!iso) return 'Not captured yet'
  const [y, m, d] = iso.split('-').map(Number)
  return fmtDate(new Date(y ?? 0, (m ?? 1) - 1, d ?? 1))
}

export function ServerOrderEdit({ srv, order }: { srv: ServerOrder; order: string }) {
  const { account } = useSession()
  const page = useOrderPage(srv.uuid)
  const writes = useOrderPageWrites(srv.uuid)
  const { openModal, closeModal, toast } = useUi()
  const d = page.detail
  const locked = !account?.capabilities.includes('orders.edit')
    ? 'Changing an order’s details needs permission to edit orders. Ask a company admin for access.'
    : page.failed
      ? 'The details could not be read from the server. Reload to try again.'
      : !d
        ? 'Loading the details.'
        : null
  const names = (list: readonly string[] | undefined) => (list?.length ? list.join(', ') : 'Not captured yet')

  const edit = () => {
    if (!d) return
    openModal({
      title: `Edit ${order}`,
      body: (
        <EditForm
          detail={d}
          onCancel={closeModal}
          onSave={async (change) => {
            const refused = await writes.change({ expected_status: d.status, lock_version: d.lock_version }, change)
            if (refused) return refused
            closeModal()
            toast({ title: 'Details saved', rec: order })
            return null
          }}
        />
      ),
    })
  }

  return (
    <Card>
      <CardHead
        title="Search details"
        actions={
          <Btn size="sm" variant="outline" {...blockedBy(locked)} onClick={edit}>
            Edit details
          </Btn>
        }
      />
      <CardBody>
        <Fields>
          <Field label="Client file number" as="text">
            <span className="inline-flex items-center gap-1 font-mono">
              {d?.client_file_number ?? 'Not captured yet'}
              {d?.client_file_number ? <CopyButton value={d.client_file_number} what="file number" /> : null}
            </span>
          </Field>
          <Field label="Parcel ID" as="text">
            <span className="inline-flex items-center gap-1 font-mono">
              {d?.parcel_number ?? 'Not captured yet'}
              {d?.parcel_number ? <CopyButton value={d.parcel_number} what="parcel ID" /> : null}
            </span>
          </Field>
          <Field label="Effective date" as="text">
            <span>{dayText(d?.effective_on ?? null)}</span>
          </Field>
          <Field label="Buyers" as="text">
            <span>{names(d?.buyers)}</span>
          </Field>
          <Field label="Sellers" as="text">
            <span>{names(d?.sellers)}</span>
          </Field>
          <Field label="Instructions" as="text" wide>
            <span>{d?.instructions ?? 'None'}</span>
          </Field>
        </Fields>
      </CardBody>
    </Card>
  )
}
