import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { ActivityFeed, Composer, type FeedEntry } from '@/shared/ui/ActivityFeed'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Inline, Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { ReachLink, telOf } from '@/shared/editors/ReachLink'
import { useUi } from '@/shared/ui/UiProvider'
import { now } from '@/shared/lib/clock'
import type { Client } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { useLeads } from '@/domain/leads/leads'
import { updateLead } from '@/domain/leads/leadWrites'
import { leadRefusal, useLeadBook } from '@/domain/leads/leadBook'
import { useLeadDetail, useLeadWrites } from '@/domain/leads/useLeadsServer'
import { contactName, ownerName } from '@/domain/leads/leads.map'
import { seedFeed, serverFeed } from './leadDetail'

interface Person {
  key: string
  name: string
  role: string | null
  email: string | null
  phone: string | null
  main: boolean
}

function Layout({ client, people, feed, lead, onNote }: { client: Client; people: Person[]; feed: FeedEntry[]; lead: string | null; onNote: ((text: string) => Promise<string | null>) | null }) {
  const go = useGo()
  const own: Person[] = client.e || client.p ? [{ key: 'client', name: client.n, role: 'On the client record', email: client.e || null, phone: client.p || null, main: !people.length }] : []
  const all = [...own, ...people]
  const openLead: ReactNode = lead ? (
    <Btn variant="outline" size="sm" onClick={() => go({ to: '/clients/prospects/$leadId', params: { leadId: lead } })}>
      Open the prospect record
    </Btn>
  ) : null
  return (
    <div className="grid items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0" aria-labelledby="cl-notes">
        <SectionHead id="cl-notes">Notes</SectionHead>
        {onNote ? (
          <Card padded bottom={16}>
            <Composer label="Add a note" placeholder="Everyone who can open this client will see it" send="Add note" onSend={onNote} />
          </Card>
        ) : (
          <Note bottom={12}>A client record keeps no notes of its own. Notes and contacts from the prospect it was won from show here once there is one.</Note>
        )}
        <ActivityFeed label={`Notes on ${client.n}`} entries={feed} empty="No notes yet." />
      </section>
      <Card>
        <CardHead title="Contacts" actions={openLead} />
        <CardBody>
          {all.length ? (
            all.map((c, i) => (
              <div key={c.key} className={i ? 'border-t border-border py-3' : 'pb-3'}>
                <Inline gap={8}>
                  <b className="text-sm">{c.name}</b>
                  {c.main ? <Chip kind="b">Main</Chip> : null}
                </Inline>
                {c.role ? <div className="mt-1 text-13 text-ink2">{c.role}</div> : null}
                <div className="mt-1 grid justify-items-start">
                  {c.email ? <ReachLink href={`mailto:${c.email}`} icon="mail">{c.email}</ReachLink> : null}
                  {c.phone ? <ReachLink href={telOf(c.phone)} icon="phone" mono>{c.phone}</ReachLink> : null}
                </div>
              </div>
            ))
          ) : (
            <p className="tf-muted">No email or phone is on file. Add them with Edit on the Overview.</p>
          )}
        </CardBody>
      </Card>
    </div>
  )
}

function SeedContacts({ client }: { client: Client }) {
  const { me } = useSession()
  const { toast } = useUi()
  const lead = useLeads().find((l) => l.client === client.n)
  const people = (lead?.contacts ?? []).map((c, i) => ({ key: `${i}-${c.e}`, name: c.n && c.n !== '—' ? c.n : c.e, role: c.role || null, email: c.e || null, phone: c.p || null, main: !!c.main }))
  const onNote = lead
    ? (t: string) => {
        const refused = updateLead(me, lead.id, (l) => ({ ...l, notes: [...l.notes, { w: me.id, at: now(), t }] }))
        if (!refused) toast({ title: 'Note added', rec: client.n })
        return Promise.resolve(refused)
      }
    : null
  return <Layout client={client} people={people} feed={lead ? seedFeed(lead.notes) : []} lead={lead?.id ?? null} onNote={onNote} />
}

function ServerContacts({ client }: { client: Client }) {
  const book = useLeadBook()
  const staff = useStaff()
  const { account } = useSession()
  const { toast } = useUi()
  const writes = useLeadWrites()
  const id = book.leads.find((l) => client.id && l.client_id === client.id)?.id
  const lead = useLeadDetail(id).data
  const me = account ? { id: account.account_id, name: account.name } : null
  const people = (lead?.contacts ?? []).map((c) => ({ key: c.id, name: contactName(c), role: c.role, email: c.email, phone: c.phone, main: c.is_main }))
  const refused = leadRefusal(book, 'Adding a note')
  const onNote = lead
    ? async (t: string) => {
        if (refused) return refused
        const out = await writes.note(lead.id, 'note', t)
        if (!out.error) toast({ title: 'Note added', rec: client.n })
        return out.error
      }
    : null
  return <Layout client={client} people={people} feed={lead ? serverFeed(lead.activities, (who) => ownerName(who, staff, me)) : []} lead={lead?.id ?? null} onNote={onNote} />
}

export function ClientContacts({ client }: { client: Client }) {
  return useLeadBook().server ? <ServerContacts client={client} /> : <SeedContacts client={client} />
}
