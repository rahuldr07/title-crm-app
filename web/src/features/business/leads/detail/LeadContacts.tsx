import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import type { LeadContact } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'
import { RowActions } from '@/shared/ui/RowActions'
import { ReachLink, telOf } from '@/shared/editors/ReachLink'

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
    <Card>
      <CardHead title="Contacts" />
      <CardBody>
      {contacts.map((c, i) => (
        <div
          key={`${c.n}-${c.e}-${i}`}
          className={i ? 'border-t border-border py-3' : 'pb-3'}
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
          <div className="mt-1 grid justify-items-start">
            {c.e ? <ReachLink href={`mailto:${c.e}`} icon="mail">{c.e}</ReachLink> : null}
            {c.p ? <ReachLink href={telOf(c.p)} icon="phone" mono>{c.p}</ReachLink> : null}
          </div>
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
      </CardBody>
    </Card>
  )
}
