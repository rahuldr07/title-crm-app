import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Inline } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { fmtDT, TZ } from '@/shared/lib/format'
import { etWall } from '@/domain/orders/orders.map'
import { useBook } from '@/domain/clients/clientBook'
import { useAliasWrites, useClientAliases } from '@/domain/intake/useIntakeServer'

const KIND = { client_address: 'Address', product: 'Product', county: 'County' } as const

export function ClientAliases({ clientId, name }: { clientId: string; name: string }) {
  const { caps } = useBook()
  const { toast } = useUi()
  const writes = useAliasWrites()
  const { data, isError } = useClientAliases(clientId)
  const [removing, setRemoving] = useState<string | null>(null)
  const remove = async (id: string) => {
    setRemoving(id)
    const error = await writes.remove(id).finally(() => setRemoving(null))
    toast(error ? { title: 'Not removed', rec: name, text: error } : { title: 'Removed', rec: name, text: 'The next mail is read without it' })
  }
  return (
    <div className="mt-(--stack)">
      <Card>
        <CardHead title="Learned from mail" />
        <CardBody>
          {isError ? (
            <p className="tf-muted">What was learned could not be read.</p>
          ) : data && data.length === 0 ? (
            <p className="tf-muted">Nothing learned yet. When someone corrects the client, product or county on a mail from this client, the words the mail used are remembered here.</p>
          ) : (
            (data ?? []).map((a, i) => (
              <div key={a.id} className={i ? 'border-t border-border py-3' : 'pb-3'}>
                <Inline gap={8} justify="space-between" wrap>
                  <span className="min-w-0 break-words text-sm">
                    <b>{KIND[a.kind]}</b> “{a.text}”{a.target_name ? ` → ${a.target_name}` : ''}
                  </span>
                  {caps.manageClients ? (
                    <Btn size="sm" variant="outline" disabled={removing === a.id} why="Removing" onClick={() => void remove(a.id)}>
                      Remove
                    </Btn>
                  ) : null}
                </Inline>
                <div className="mt-1 text-13 text-ink2">
                  Learned {fmtDT(etWall(a.learned_at))} {TZ} by {a.by ?? 'a person'}
                </div>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  )
}
