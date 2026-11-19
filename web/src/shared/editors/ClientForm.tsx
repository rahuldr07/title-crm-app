import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { money } from '@/shared/lib/format'
import { invoicesNow } from '@/domain/invoices/invoices'
import { clientFigures } from '@/domain/invoices/billing'
import { saveClient, useClients } from '@/domain/company/clients'
import type { Client } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { clientSchema } from './clientSchema'
import { useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { PER_ORDER } from '@/domain/clients/clients.map'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { deniedByServer } from '@/domain/auth/capWords'

const TERMS = ['Net 15', 'Net 30', 'Net 45', 'Per order', 'Prepaid']
const SERVER_TERMS = ['Net 30', PER_ORDER]
const SERVER_REFUSAL =
  deniedByServer('Changing a client', 'clients.manage')
export type ClientSave = (next: Client) => string | null

export function ClientForm({
  name,
  draft,
  save,
  onCancel,
  onDone,
}: {
  name?: string | undefined
  draft?: Partial<Client> | undefined
  save?: ClientSave | undefined
  onCancel: () => void
  onDone: (spec: ToastSpec) => void
}) {
  const { me, can } = useSession()
  const clients = useClients()
  const { server, caps } = useBook()
  const writes = useBookWrites()
  const onServer = server && !save
  const c = clients.find((x) => x.n === name)
  const from = c ?? draft
  const deal = from?.deal
  const fig = c && !onServer ? clientFigures(c, invoicesNow(clients)) : null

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
      const done = (failed: string | null) => (failed ? alert.fail(failed) : onDone({ title: name ? 'Client saved' : 'Client added', rec: next.n }))
      if (c?.id) void writes.saveClient(c.id, perOrder, next.active !== false, c.active !== false).then(done)
      else void writes.addClient(next.dn, next.n, perOrder, next.active !== false).then(done)
      return
    }
    const refused = save ? save(next) : saveClient(me, next, name)
    if (refused) return alert.fail(refused)
    onDone({ title: name ? 'Client saved' : 'Client added', rec: next.n })
  }

  return (
    <Form form={form} onSubmit={submit}>
      <FormAlert alert={alert} bottom={14} />

      <Fields>
        <Field
          label="Client name"
          name="n"
          hint={c ? 'Fixed once the client exists: invoices, turnaround promises and order prefixes are filed under it.' : undefined}
        >
          <Input field id="c-n" placeholder="e.g. Ridgeline Title" autoComplete="off" readOnly={!!c} />
        </Field>
        <Field
          label="Client code"
          name="dn"
          hint={
            onServer && c
              ? 'Fixed once the client exists on the server.'
              : 'Short code that starts the client’s order-number prefixes and appears on its invoices.'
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
              ['0', 'Inactive, no new orders'],
            ]}
          />
        </Field>
        {can('pricing') ? (
          <Field label="Deal value (USD)" name="deal">
            <Input field mono id="c-deal" inputMode="decimal" prefix="$" autoComplete="off" disabled={onServer} />
          </Field>
        ) : null}
      </Fields>

      {onServer ? (
        <Banner tone="info" margin="16px 0 0">
          <span className="text-13">
            The server keeps the name, code, whether invoices are raised per order, and active or inactive. Email, phone, other
            payment terms and deal value stay in this browser’s seed data for now.
          </span>
        </Banner>
      ) : null}

      {c && !onServer ? (
        <Banner tone="info" margin="16px 0 0">
          <span className="text-13">
            <b>{fig ? fig.orders.toLocaleString() : 0} orders</b>
            {can('pricing') ? <> and <b>{money(fig?.invoiced ?? 0)}</b> invoiced</> : null} to date.
            Changing the code does not rewrite past order numbers.
          </span>
        </Banner>
      ) : c ? null : (
        <Banner
          tone="info"
         
          title={<span className="text-13">Set their turnaround and prices next</span>}
          margin="16px 0 0"
        >
          <span className="text-13">
            A new client falls back to the 24h default until you give them their own SLA, and to the standard price of each product until you agree theirs on Prices.
          </span>
        </Banner>
      )}

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{name ? 'Save changes' : 'Add client'}</Btn>
      </FormActions>
    </Form>
  )
}
