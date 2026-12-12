import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Note } from '@/shared/ui/Layout'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { DocSet } from '@/shared/lib/docView'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderPage, useOrderPageWrites } from '@/domain/orders/useOrderPage'
import type { OrderEdit, WireOrderDetail } from '@/domain/orders/orders.api'
import type { OrderForm } from '@/domain/intake/searchForms'
import type { ServerOrder } from '@/data/types'
import { orderEditSchema } from './orderEditSchema'
import { editOf, valuesOf } from './orderEdit'
import { OrderDetails } from './OrderDetails'
import type { Point } from './rows'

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

export function ServerOrderDetails({ srv, order, form, place, set, failed, lit, onPoint }: { srv: ServerOrder; order: string; form: OrderForm | null; place: string; set: DocSet | null; failed: boolean; lit: string | null; onPoint: Point }) {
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

  if (!d && !form) return <Note margin={0}>{page.failed ? 'The details could not be read from the server. Reload to try again.' : 'Loading the details.'}</Note>
  return (
    <OrderDetails
      form={form}
      detail={d}
      place={place}
      set={set}
      failed={failed}
      lit={lit}
      onPoint={onPoint}
      edit={
        <Btn size="sm" variant="outline" {...blockedBy(locked)} onClick={edit}>
          Edit details
        </Btn>
      }
    />
  )
}
