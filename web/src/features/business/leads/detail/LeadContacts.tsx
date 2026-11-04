import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import type { LeadContact } from '@/data/types'
import { Anchor, MailLink } from '@/shared/ui/Anchor'
import { Inline, Note } from '@/shared/ui/Layout'
import { RowActions } from '@/shared/ui/RowActions'

export function LeadContacts({
  contacts,
  onEdit,
  onMain,
  onRemove,
}: {
  contacts: LeadContact[]
  onEdit: (index: number) => void
  onMain: (index: number) => void
  onRemove: (index: number) => void
}) {
  return (
    <Card padded>
      <h2 className="tf-eyebrow mb-2.5">Contacts</h2>
      {contacts.map((c, i) => (
        <div
          key={`${c.n}-${c.e}-${i}`}
          className="py-3 px-0"
          style={{ borderTop: i ? '1px solid var(--border)' : undefined }}
        >
          <Inline gap={8}>
            <b className="text-sm">{c.n}</b>
            {c.main ? <Chip kind="b">Main</Chip> : null}
            <span className="ml-auto">
              <RowActions
                name={c.n || c.e}
                actions={[
                  { label: 'Edit', onSelect: () => onEdit(i) },
                  { label: 'Make main', refused: c.main ? `${c.n || c.e} is already the main contact.` : null, onSelect: () => onMain(i) },
                  {
                    label: 'Remove',
                    danger: true,
                    refused: contacts.length === 1 ? 'A lead keeps at least one contact. Add another first.' : null,
                    onSelect: () => onRemove(i),
                  },
                ]}
              />
            </span>
          </Inline>
          <div className="text-13 text-muted-foreground mt-1">
            {c.role}
          </div>
          {c.e ? (
            <div className="text-13 mt-1">
              <MailLink address={c.e} />
            </div>
          ) : null}
          {c.p ? (
            <div className="font-mono tabular-nums text-13 mt-0.5">
              <Anchor href={`tel:${c.p.replace(/[^\d+]/g, '')}`}>{c.p}</Anchor>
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
