import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import type { WireProduct } from '@/domain/clients/clients.api'
import { productSchema } from './productSchema'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function ProductForm({
  product,
  onCancel,
  onDone,
}: {
  product?: WireProduct | undefined
  onCancel: () => void
  onDone: (spec: ToastSpec) => void
}) {
  const { products } = useBook()
  const writes = useBookWrites()
  const alert = useFormAlert()
  const form = useZodForm(productSchema((code) => !product && products.some((p) => p.code === code)), {
    code: product?.code ?? '',
    name: product?.name ?? '',
  })

  return (
    <Form
      form={form}
      onSubmit={({ code, name }) => {
        const denied = bookRefusal('manageClients', 'clients.manage', 'Changing a product')
        if (denied) return alert.fail(denied)
        const done = (failed: string | null) => (failed ? alert.fail(failed) : onDone({ title: product ? 'Product saved' : 'Product added', rec: code }))
        if (product) void writes.renameProduct(product.id, name).then(done)
        else void writes.addProduct(code, name).then(done)
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        <Field label="Code" name="code" hint={product ? 'Fixed once the product exists.' : 'Capital letters, numbers or underscores, like FS or TITLE_PLUS.'}>
          <Input field mono id="pd-code" maxLength={16} autoComplete="off" readOnly={!!product} />
        </Field>
        <Field label="Name" name="name">
          <Input field id="pd-name" placeholder="e.g. Full search" autoComplete="off" />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{product ? 'Save' : 'Add product'}</Btn>
      </FormActions>
    </Form>
  )
}
