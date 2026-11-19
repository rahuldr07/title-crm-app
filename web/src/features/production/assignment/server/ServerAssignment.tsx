import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { PageHead } from '@/shared/ui/PageHead'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Empty } from '@/shared/ui/Banner'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useAssignmentWrites, useAssignmentWritesPending, useServerCapacity, useServerExceptions } from '@/domain/assignment/useAssignmentServer'
import { ServerExceptions } from './ServerExceptions'
import { ServerCapacity } from './ServerCapacity'

type Tab = 'Exceptions' | 'Capacity'
const TABS: Tab[] = ['Exceptions', 'Capacity']

export function ServerAssignment() {
  const { tab: tabParam } = useSearch({ from: '/team' })
  const navigate = useGo()
  const tab: Tab = tabParam === 'Capacity' ? tabParam : 'Exceptions'
  const setTab = (t: Tab) => navigate({ to: '/team', search: t === 'Exceptions' ? { part: 'assign' } : { part: 'assign', tab: t }, replace: true })
  const { toast } = useUi()
  const exceptions = useServerExceptions()
  const capacity = useServerCapacity()
  const writes = useAssignmentWrites()
  const busy = useAssignmentWritesPending()
  const waiting = exceptions.data?.total ?? 0
  const [fault, refuse] = useRefusal()

  const rerun = async () => {
    const out = await writes.replace()
    if (out.error) {
      refuse(out.error)
      return
    }
    refuse(null)
    const r = out.value
    toast({ tone: 'info', title: 'Re-run finished', rec: 'Re-run', ...(r ? { text: `${r.placed} placed, ${r.replaced} moved, ${r.kept} kept.` } : {}) })
  }

  return (
    <>
      <PageHead
        band
        title="Assignment"
        sub={`${waiting} need a person`}
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/team' })}>
              Team
            </Btn>
            <Btn variant="outline" busy={busy} onClick={() => void rerun()}>
              Re-run
            </Btn>
          </>
        }
        tabs={<Tabs id="assign" tabs={[['Exceptions', waiting || null], 'Capacity']} value={tab} onChange={setTab} />}
      />
      <Fault text={fault} />
      <TabPanel id="assign" index={TABS.indexOf(tab)}>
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
      </TabPanel>
    </>
  )
}
