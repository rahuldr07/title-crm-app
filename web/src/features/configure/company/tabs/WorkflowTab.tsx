import { Refusal } from '@/shared/lib/refusal'
import { moveStatus, removeStatus, useStatuses } from '@/domain/company/statuses'
import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { RowActions, moveActions } from '@/shared/ui/RowActions'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { Rows } from '@/shared/ui/DetailList'
import { SecHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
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

const WTABS = ['Stages', 'Naming'] as const
type WTab = (typeof WTABS)[number]

const MAIN_LINE = 7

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
            toast(`${name} deleted`)
          },
        })

  const exportStatuses = () =>
    downloadCSV(csvName('statuses'), [
      ['Status', 'Key', 'Where', 'Orders here now'],
      ...statuses.map(([k, v], i) => [
        v[0],
        k,
        i < MAIN_LINE ? `Main line · position ${i + 1}` : 'Exception branch',
        orders.filter((o) => o.stt === k).length,
      ]),
    ])

  return (
    <>
      <Fault text={fault} />
      <SecHead
        sub="The stages an order moves through, and what each is called."
        actions={
          <Btn
            variant="outline"
            onClick={() => {
              const out = exportStatuses()
              toast(`${out.name} — ${out.rows.length - 1} statuses`)
            }}
          >
            Export
          </Btn>
        }
      />
      <Tabs tabs={[...WTABS]} value={tab} onChange={setTab}>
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
              <Rows bare>
                {statuses.map(([k, v], i) => {
                  const used = orders.filter((o) => o.stt === k).length
                  return (
                    <div className="rw" key={k}>
                      <span
                        className="w-3 h-3 rounded-sm"
                        style={{ background: v[1] }}
                        aria-hidden="true"
                      />
                      <span>
                        <b>{v[0]}</b>
                        <div className="sd">
                          {i < MAIN_LINE ? `Main line · position ${i + 1}` : 'Exception branch'}
                          {used ? ` · ${used} order${used === 1 ? '' : 's'} here now` : ''}
                        </div>
                      </span>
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
                    </div>
                  )
                })}
              </Rows>
            </Card>

            {server ? (
              <Note top={12}>
                The server owns these fourteen statuses. A name and the pause and reason rules can be changed here; adding,
                deleting, reordering and colours stay seed-side and are off while connected.
              </Note>
            ) : null}

            <Banner kind="b" icon="⚑" title="A status in use cannot be deleted" top={16}>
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
            <div className="tsc">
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
                      <td className="mono">{r.short}</td>
                      <td className="gr">{r.used}</td>
                    </tr>
                  ))}
                </tbody>
              </MatrixTable>
            </div>
            <Banner
              kind="r"
              icon="⚑"
              title={'“Sent” and “Completed” were two names for one thing'}
              top={16}
            >
              Reports counted 8,746 Completed while the board counted 8,747 Sent. There is now one
              name.
            </Banner>
          </Card>
        )}
      </Tabs>
    </>
  )
}
