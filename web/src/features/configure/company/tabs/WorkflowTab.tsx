import { Refusal } from '@/shared/lib/refusal'
import { moveStatus, removeStatus, useStatuses } from '@/domain/company/statuses'
import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { RowActions, moveActions } from '@/shared/ui/RowActions'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { SecHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useGo } from '@/shared/hooks/useGo'
import { StatusForm, StatusInUse } from '@/features/configure/company/forms/StatusForm'
import { useOrders } from '@/domain/orders/orders'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { setNaming, useNaming } from '@/domain/company/naming'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Input } from '@/shared/ui/Controls'
import { useBook } from '@/domain/clients/clientBook'
import { useDepartments } from '@/domain/company/departments'
import { useClock } from '@/domain/assignment/turnaround'
import { whereText, workflowLine } from '@/domain/company/workflowLine'
import { LINE_GROUPS, lineDetail, lineGroup } from '@/features/configure/company/workflowGroups'

const WTABS = ['Stages', 'Naming'] as const
type WTab = (typeof WTABS)[number]

export function WorkflowTab() {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const { openModal, closeModal, closeAll, toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const statuses = useStatuses()
  const orders = useOrders()
  const naming = useNaming()
  const [tab, setTab] = useState<WTab>('Stages')
  const { server } = useBook()
  const depts = useDepartments()
  const clock = useClock()
  const where = workflowLine(statuses, depts, naming, clock)

  const editStatus = (k?: string) =>
    openModal({
      title: k ? `Edit ${statuses.find(([x]) => x === k)?.[1][0] ?? ''}` : 'Add a status',
      body: (
        <StatusForm
          statusKey={k}
          onCancel={closeModal}
          onDone={(m) => { closeModal(); toast(m) }}
        />
      ),
    })

  const deleteStatus = (k: string, name: string, used: number) =>
    used
      ? openModal({
          title: 'That status is in use',
          body: <StatusInUse name={name} used={used} onCancel={closeModal} onSee={() => { closeModal(); navigate({ to: '/orders' }) }} />,
        })
      : ask({
          intent: 'loss',
          title: `Delete ${name}?`,
          body: 'Nothing is using it, so nothing breaks.',
          confirm: 'Delete the status',
          cancel: 'Keep it',
          onConfirm: () => {
            const refused = removeStatus(me, k)
            if (refused) throw new Refusal(refused)
            closeAll()
            toast({ title: 'Status deleted', rec: name })
          },
        })

  const exportStatuses = () =>
    downloadCSV(csvName('statuses'), [
      ['Status', 'Key', 'Where', 'Orders here now'],
      ...statuses.map(([k, v]) => [
        v[0],
        k,
        whereText(where[k]),
        orders.filter((o) => o.stt === k).length,
      ]),
    ])

  return (
    <>
      <Fault text={fault} />
      <SecHead
        sub="Order stages and their names."
        actions={
          <Btn
            variant="outline"
            onClick={() => {
              const out = exportStatuses()
              toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} statuses` })
            }}
          >
            Export
          </Btn>
        }
      />
      <Seg label="Workflow view" style={{ marginBottom: 18 }} value={tab} onChange={setTab} options={WTABS.map((x) => [x, x] as const)} />
      {tab === 'Stages' ? (
          <>
            <Card>
              <CardHead
                title="Stages and statuses"
                actions={
                  <Btn size="sm" disabled={server} why="Statuses are not on the server yet, so they cannot be changed here." onClick={() => editStatus()}>
                    ＋ Add status
                  </Btn>
                }
              />
              {LINE_GROUPS.map(([g, heading]) => {
                const rows = statuses.map((row, i) => ({ row, i })).filter(({ row: [k] }) => lineGroup(where[k]) === g)
                if (!rows.length) return null
                return (
                  <section key={g} aria-label={heading}>
                    <h3 className="border-t border-border bg-muted px-4 py-2 text-13 font-semibold">{heading}</h3>
                    <List bare>
                      {rows.map(({ row: [k, v], i }) => {
                        const used = orders.filter((o) => o.stt === k).length
                        const detail = [lineDetail(where[k]), used ? (k === 'sent' ? `${used} delivered` : `${used} order${used === 1 ? '' : 's'} here now`) : '']
                          .filter(Boolean)
                          .join(' · ')
                        return (
                          <ListItem
                            key={k}
                            icon={<span className="block h-3 w-3 rounded-sm" style={{ background: v[1] }} aria-hidden="true" />}
                            title={v[0]}
                            detail={detail || undefined}
                            right={
                              <RowActions
                                name={v[0]}
                                actions={
                                  server
                                    ? [{ label: 'Edit', onSelect: () => editStatus(k) }]
                                    : [
                                        ...moveActions(v[0], i, statuses.length, (dir) => refuse(moveStatus(me, k, dir))),
                                        { label: 'Edit', onSelect: () => editStatus(k) },
                                        { label: 'Delete', danger: true, onSelect: () => deleteStatus(k, v[0], used) },
                                      ]
                                }
                              />
                            }
                          />
                        )
                      })}
                    </List>
                  </section>
                )
              })}
            </Card>

            {server ? (
              <Note top={12}>
                The server owns these fourteen statuses. A name and the pause and reason rules can be changed here; adding,
                deleting, reordering and colours stay seed-side and are off while connected.
              </Note>
            ) : null}

            <Banner tone="info" title="A status in use cannot be deleted" top={16}>
              Deleting a status that live orders point at would orphan them, so the delete is refused
              with a count rather than allowed.
            </Banner>
          </>
        ) : (
          <Card padded>
            <Label>Names used across the product</Label>
            <Note bottom={14}>
              One name per concept, used on every screen and every export. Renaming here renames it
              everywhere.
              {server ? ' Names of order statuses belong to the server while it is connected: change them on the Stages tab.' : ''}
            </Note>
            <MatrixTable label="Names used across the product">
              <thead>
                <tr>
                  <Th>Concept</Th>
                  <Th>Display name</Th>
                  <Th>Short code</Th>
                  <Th>Used on</Th>
                </tr>
              </thead>
              <tbody>
                {naming.map((r) => (
                  <tr key={r.concept}>
                    <td>{r.concept}</td>
                    <td>
                      <Input
                        style={{ maxWidth: 190 }}
                        label={`Display name for ${r.concept}`}
                        disabled={server && r.status !== null}
                        defaultValue={r.name}
                        key={`${r.concept}-${r.name}`}
                        onBlur={(e) => refuse(setNaming(me, r.concept, e.target.value))}
                      />
                    </td>
                    <td className="font-mono tabular-nums">{r.short}</td>
                    <td>{r.used}</td>
                  </tr>
                ))}
              </tbody>
            </MatrixTable>
            <Banner
              tone="warning"
              title={'“Sent” and “Completed” were two names for one thing'}
              top={16}
            >
              Reports counted 8,746 Completed while the board counted 8,747 Sent. There is now one
              name.
            </Banner>
          </Card>
        )}
    </>
  )
}
