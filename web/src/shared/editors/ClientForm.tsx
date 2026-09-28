import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input, Select } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { money } from '@/shared/lib/format'
import { removeClient, saveClient, useClients } from '@/domain/company/clients'
import type { Client } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { clientSchema } from './clientSchema'

const TERMS = ['Net 15', 'Net 30', 'Net 45', 'Per order', 'Prepaid']
export type ClientSave = (next: Client) => string | null

export function ClientForm({
  name,
  draft,
  save,
  onCancel,
  onDone,
  onRemove,
}: {
  name?: string | undefined
  draft?: Partial<Client> | undefined
  save?: ClientSave | undefined
  onCancel: () => void
  onDone: (message: string) => void
  onRemove: (name: string) => void
}) {
  const { me, can } = useSession()
  const clients = useClients()
  const c = clients.find((x) => x.n === name)
  const from = c ?? draft
  const deal = from?.deal

  const form = useZodForm(clientSchema(clients, name), {
    n: from?.n ?? '',
    dn: from?.dn ?? '',
    e: from?.e ?? '',
    p: from?.p ?? '',
    terms: from?.terms ?? 'Net 30',
    active: from?.active === false ? '0' : '1',
    deal: deal ? String(deal) : '',
  })
  const alert = useFormAlert()

  const submit = ({ deal: typedDeal, ...typed }: Pick<Client, 'n' | 'dn' | 'e' | 'p' | 'terms' | 'active'> & { deal: number }) => {
    const next: Client = { ...(c ?? { orders: 0, inv: 0, total: 0, paid: 0 }), ...typed, deal: typedDeal || undefined }
    const refused = save ? save(next) : saveClient(me, next, name)
    if (refused) return alert.fail(refused)
    onDone(name ? `${next.n} saved` : `${next.n} added`)
  }

  return (
    <Form form={form} onSubmit={submit}>
      <FormAlert alert={alert} bottom={14} />

      <Fields>
        <Field
          label="Client name"
          name="n"
          hint={c ? 'Fixed once the client exists — invoices, turnaround promises and order prefixes are filed under it.' : undefined}
        >
          <Input field id="c-n" placeholder="e.g. Ridgeline Title" autoComplete="off" readOnly={!!c} />
        </Field>
        <Field label="Code on orders" name="dn" hint="Short code shown instead of the full name on internal screens and order numbers.">
          <Input field mono id="c-dn" maxLength={6} placeholder="RDG" autoComplete="off" />
        </Field>
        <Field label="Email" name="e">
          <Input field id="c-e" type="email" placeholder="orders@client.com" autoComplete="off" />
        </Field>
        <Field label="Phone" name="p">
          <Input field id="c-p" type="tel" autoComplete="off" />
        </Field>
        <Field label="Payment terms" name="terms">
          <Select field id="c-t" options={TERMS.map((t) => [t, t] as const)} />
        </Field>
        <Field label="Status" name="active">
          <Select
            field
            id="c-a"
            options={[
              ['1', 'Active'],
              ['0', 'Inactive — no new orders'],
            ]}
          />
        </Field>
        {can('pricing') ? (
          <Field label="Deal value (USD)" name="deal">
            <Input field mono id="c-deal" type="number" step="1" min="0" autoComplete="off" />
          </Field>
        ) : null}
      </Fields>

      {c ? (
        <Banner kind="b" icon="◔" margin="16px 0 0">
          <span className="text-small">
            <b>{c.orders.toLocaleString()} orders</b> and <b>{money(c.total)}</b> invoiced to date.
            Changing the code does not rewrite past order numbers.
          </span>
        </Banner>
      ) : (
        <Banner
          kind="b"
          icon="◷"
          title={<span className="text-small">Set their turnaround next</span>}
          margin="16px 0 0"
        >
          <span className="text-small">
            A new client falls back to the 24h default until you give them their own SLA.
          </span>
        </Banner>
      )}

      <FormActions>
        <Btn variant="ghost" onClick={onCancel}>
          Cancel
        </Btn>
        {name ? (
          <Btn variant="danger" onClick={() => onRemove(name)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit>{name ? 'Save changes' : 'Add client'}</Btn>
      </FormActions>
    </Form>
  )
}

export function ClientDelete({
  name,
  onCancel,
  onDone,
}: {
  name: string
  onCancel: () => void
  onDone: (message: string) => void
}) {
  const { me } = useSession()
  const clients = useClients()
  const c = clients.find((x) => x.n === name)
  if (!c) return null

  return (
    <>
      <Note plain size="body">
        {c.orders ? (
          <>
            They have <b>{c.orders.toLocaleString()} orders</b> and <b>{money(c.total)}</b> invoiced.
            Removing them takes that history with them.
          </>
        ) : (
          'They have no orders or invoices.'
        )}
      </Note>
      <Banner kind="r" icon="⚑" top={14}>
        <span className="text-small">
          Marking them inactive stops new orders without losing anything. Removing is only right
          when the record should never have existed.
        </span>
      </Banner>
      <FormActions>
        <Btn variant="ghost" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn
          variant="danger"
          onClick={() => {
            onDone(removeClient(me, name) ?? `${name} removed`)
          }}
        >
          Remove {name}
        </Btn>
      </FormActions>
    </>
  )
}
