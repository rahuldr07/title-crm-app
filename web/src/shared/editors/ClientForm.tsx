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
import { useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { PER_ORDER } from '@/domain/clients/clients.map'

const TERMS = ['Net 15', 'Net 30', 'Net 45', 'Per order', 'Prepaid']
const SERVER_TERMS = ['Net 30', PER_ORDER]
const SERVER_REFUSAL =
  'Changing a client needs the “clients.manage” capability, and the server has not given it to your account. A company admin can make the change, or give your role that capability.'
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
  const { server, caps } = useBook()
  const writes = useBookWrites()
  const onServer = server && !save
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
    if (onServer) {
      if (!caps.manageClients) return alert.fail(SERVER_REFUSAL)
      const perOrder = next.terms === PER_ORDER
      const done = (failed: string | null) => (failed ? alert.fail(failed) : onDone(name ? `${next.n} saved` : `${next.n} added`))
      if (c?.id) void writes.saveClient(c.id, perOrder, next.active !== false, c.active !== false).then(done)
      else void writes.addClient(next.dn, next.n, perOrder, next.active !== false).then(done)
      return
    }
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
        <Field
          label="Code on orders"
          name="dn"
          hint={
            onServer && c
              ? 'Fixed once the client exists on the server.'
              : 'Short code shown instead of the full name on internal screens and order numbers.'
          }
        >
          <Input field mono id="c-dn" maxLength={6} placeholder="RDG" autoComplete="off" readOnly={onServer && !!c} />
        </Field>
        <Field label="Email" name="e">
          <Input field id="c-e" type="email" placeholder="orders@client.com" autoComplete="off" disabled={onServer} />
        </Field>
        <Field label="Phone" name="p">
          <Input field id="c-p" type="tel" autoComplete="off" disabled={onServer} />
        </Field>
        <Field label="Payment terms" name="terms">
          <Select field id="c-t" options={(onServer ? SERVER_TERMS : TERMS).map((t) => [t, t] as const)} />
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
            <Input field mono id="c-deal" type="number" step="1" min="0" autoComplete="off" disabled={onServer} />
          </Field>
        ) : null}
      </Fields>

      {onServer ? (
        <Banner kind="b" icon="◷" margin="16px 0 0">
          <span className="text-small">
            The server keeps the name, code, whether invoices are raised per order, and active or inactive. Email, phone, other
            payment terms and deal value stay in this browser’s seed data for now.
          </span>
        </Banner>
      ) : null}

      {c && !onServer ? (
        <Banner kind="b" icon="◔" margin="16px 0 0">
          <span className="text-small">
            <b>{(c.orders ?? 0).toLocaleString()} orders</b> and <b>{money(c.total ?? 0)}</b> invoiced to date.
            Changing the code does not rewrite past order numbers.
          </span>
        </Banner>
      ) : c ? null : (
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
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {name && !onServer ? (
          <Btn variant="destructive" onClick={() => onRemove(name)}>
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
            They have <b>{c.orders.toLocaleString()} orders</b> and <b>{money(c.total ?? 0)}</b> invoiced.
            Removing them takes that history with them.
          </>
        ) : c.orders === undefined ? (
          'The server does not hold their order history yet, so none is counted here.'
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
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn
          variant="destructive"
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
