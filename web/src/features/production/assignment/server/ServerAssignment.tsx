import { useState } from 'react'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Empty } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useAssignmentWrites, useAssignmentWritesPending, useServerCapacity, useServerExceptions } from '@/domain/assignment/useAssignmentServer'
import { ServerExceptions } from './ServerExceptions'
import { ServerCapacity } from './ServerCapacity'

type Tab = 'Exceptions' | 'Capacity'

export function ServerAssignment() {
  const [tab, setTab] = useState<Tab>('Exceptions')
  const { toast } = useUi()
  const exceptions = useServerExceptions()
  const capacity = useServerCapacity()
  const writes = useAssignmentWrites()
  const busy = useAssignmentWritesPending()
  const waiting = exceptions.data?.total ?? 0

  const rerun = async () => {
    const out = await writes.replace()
    if (out.error) return toast(out.error)
    const r = out.value
    toast(r ? `Re-run — ${r.placed} placed, ${r.replaced} moved, ${r.kept} kept` : 'Re-run finished')
  }

  return (
    <>
      <PageHead
        title="Assignment"
        sub={`Orders are placed by the rules as they arrive. ${waiting} need a person.`}
        actions={
          <Btn variant="ghost" disabled={busy} onClick={() => void rerun()}>
            Re-run
          </Btn>
        }
      />
      <Tabs tabs={[['Exceptions', waiting || null], 'Capacity']} value={tab} onChange={setTab}>
        {tab === 'Exceptions' ? (
          exceptions.isPending ? (
            <Note>Loading exceptions.</Note>
          ) : exceptions.isError || !exceptions.data ? (
            <Card>
              <Empty icon="⚑">The exceptions could not be read. Reload to try again.</Empty>
            </Card>
          ) : (
            <ServerExceptions data={exceptions.data} people={capacity.data?.people ?? []} />
          )
        ) : null}
        {tab === 'Capacity' ? (
          capacity.isPending ? (
            <Note>Loading workloads.</Note>
          ) : capacity.isError || !capacity.data ? (
            <Card>
              <Empty icon="⚑">The workloads could not be read. Reload to try again.</Empty>
            </Card>
          ) : (
            <ServerCapacity data={capacity.data} />
          )
        ) : null}
      </Tabs>
    </>
  )
}
