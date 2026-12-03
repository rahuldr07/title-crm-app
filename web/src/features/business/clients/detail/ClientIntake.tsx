import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useBook } from '@/domain/clients/clientBook'
import { changeClient } from '@/domain/clients/clients.api'
import { useClients } from '@/domain/company/clients'
import { useShadow } from '@/domain/intake/useIntakeServer'
import { failureOf } from '@/domain/orders/orderMoves'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { Fault } from '@/shared/ui/Fault'

export function ClientIntake({ clientId }: { clientId: string }) {
  const { caps } = useBook()
  const { toast } = useUi()
  const queryClient = useQueryClient()
  const on = useClients().find((c) => c.id === clientId)?.intakeAutomatic ?? false
  const { data } = useShadow(clientId)
  const [fault, setFault] = useState<string | null>(null)
  const set = async (value: 'off' | 'on') => {
    if (!caps.manageClients) return setFault('Switching this needs permission to manage clients.')
    setFault(null)
    try {
      await changeClient(clientId, { intake_automatic: value === 'on' })
      toast({ title: value === 'on' ? "Clean new orders from this client's mail are now created automatically." : "A person confirms every order from this client's mail again." })
    } catch (e) {
      setFault(failureOf(e, 'the client').message)
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['intake'] })
      await queryClient.invalidateQueries({ queryKey: ['book'] })
    }
  }
  return (
    <div className="mt-(--stack)">
      <Card>
        <CardHead title="Orders from mail" />
        <CardBody>
          {data ? (
            <p className="mb-3 text-sm">
              {data.decided > 0
                ? `Of the last ${data.decided} mails from this client that a person decided, ${data.would_create} could have become orders by themselves, and ${data.right} of those were read exactly as the person confirmed.`
                : 'No mail from this client has been decided by a person yet, so there is nothing to show.'}
            </p>
          ) : null}
          <Seg label="Create orders" value={on ? 'on' : 'off'} onChange={(v) => void set(v)} options={[['off', 'A person confirms'], ['on', 'Automatically']]} />
          <Fault text={fault} />
          {data?.paused ? <Note top={12}>Automatic orders are paused for the whole company; nothing is created by itself until they are resumed.</Note> : null}
        </CardBody>
      </Card>
    </div>
  )
}
