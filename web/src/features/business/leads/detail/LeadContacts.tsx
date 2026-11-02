import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import type { LeadContact } from '@/data/types'
import { MailLink } from '@/shared/ui/Anchor'
import { Inline, Note } from '@/shared/ui/Layout'

export function LeadContacts({ contacts, onEdit }: { contacts: LeadContact[]; onEdit: (index: number) => void }) {
  return (
    <Card padded>
      <Label>Contacts</Label>
      {contacts.map((c, i) => (
        <div
          key={`${c.n}-${c.e}-${i}`}
          className="py-3 px-0"
          style={{ borderTop: i ? '1px solid var(--hair)' : undefined }}
        >
          <Inline gap={8}>
            <b className="text-body">{c.n}</b>
            {c.main ? <Chip kind="b">Main</Chip> : null}
            <Btn
              variant="outline"
              size="sm"
              className="ml-auto py-1 px-2"
              onClick={() => onEdit(i)}
            >
              Edit
            </Btn>
          </Inline>
          <div className="text-small text-muted-foreground mt-1">
            {c.role}
          </div>
          {c.e ? (
            <div className="text-small mt-1">
              <MailLink address={c.e} />
            </div>
          ) : null}
          {c.p ? (
            <div className="font-mono tabular-nums text-label text-muted-foreground mt-0.5">
              {c.p}
            </div>
          ) : null}
        </div>
      ))}
      <Btn
        variant="outline"
        size="sm"
        className="w-full mt-3"
        onClick={() => onEdit(-1)}
      >
        ＋ Add contact
      </Btn>
      <Note size="label" top={10}>
        A firm usually has an orders desk, a manager and someone who signs. Keep them separate.
      </Note>
    </Card>
  )
}
