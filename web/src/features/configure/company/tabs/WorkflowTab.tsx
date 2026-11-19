import { Refusal } from '@/shared/lib/refusal'
import { moveStatus, retireStatus, useStatuses } from '@/domain/company/statuses'
import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { RowActions, moveActions } from '@/shared/ui/RowActions'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { SecHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { StatusForm } from '@/features/configure/company/forms/StatusForm'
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
import { statusKey } from '@/domain/clients/clients.map'
import { isOpen } from '@/domain/orders/orderState'
import { useWorkflow } from '@/domain/company/workflow'
import { useWorkflowRules } from './useWorkflowRules'
import { useWorkflowBook } from '@/domain/company/workflowBook'
import { Banner } from '@/shared/ui/Banner'
import { DraftBar } from '@/shared/ui/DraftBar'
import { blockedBy } from '@/shared/lib/buttonProps'
import { WaitingRules } from './WaitingRules'
import { StageAccessGrid } from './StageAccessGrid'
import { QcWords } from './QcWords'

const WTABS = ['Stages', 'Naming'] as const
type WTab = (typeof WTABS)[number]

export function WorkflowTab() {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const { openModal, closeModal, closeAll, toast } = useUi()
  const ask = useConfirm()
  const statuses = useStatuses()
  const orders = useOrders()
  const naming = useNaming()
  const [tab, setTab] = useState<WTab>('Stages')
  const { server } = useBook()
  const depts = useDepartments()
  const clock = useClock()
  const where = workflowLine(statuses, depts, naming, clock)
  const wf = useWorkflow()
  const rules = useWorkflowRules(wf)
  const wfBook = useWorkflowBook()
  const held = rules.draft ? 'Save or discard the rule changes first.' : null
  const waitingOf = (k: string) => wf.statuses.find((s) => statusKey(s.code) === k)
  const openOn = (k: string) => orders.filter((o) => o.stt === k && isOpen(o)).length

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

  const retire = (k: string, name: string) => {
    const used = openOn(k)
    ask({
      intent: 'check',
      title: `Retire ${name}?`,
      body: `Nobody can set it again until it is reactivated. ${used ? `${used} open order${used === 1 ? ' is' : 's are'} on it now and stay${used === 1 ? 's' : ''} until someone lifts it.` : 'No open order is on it now.'}`,
      confirm: 'Retire the status',
      cancel: 'Keep it',
      onConfirm: () => {
        const refused = retireStatus(me, k, true)
        if (refused) throw new Refusal(refused)
        closeAll()
        toast({ title: 'Status retired', rec: name })
      },
    })
  }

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
        sub={<Seg label="Workflow view" value={tab} onChange={setTab} options={WTABS.map((x) => [x, x] as const)} />}
        actions={
          <>
          {tab === 'Stages' ? (
            rules.draft ? (
              <Btn variant="outline" onClick={rules.close} {...blockedBy(rules.count > 0 && 'Save or discard the changes first.')}>
                Done
              </Btn>
            ) : (
              <Btn variant="outline" onClick={rules.edit} {...blockedBy(rules.lock)}>
                Edit rules
              </Btn>
            )
          ) : null}
          <Btn
            variant="outline"
            onClick={() => {
              const out = exportStatuses()
              toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} statuses` })
            }}
          >
            Export
          </Btn>
          </>
        }
      />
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
                    <h3 className="border-t border-border bg-surface2 px-4 py-2 text-13 font-semibold">{heading}</h3>
                    <List bare>
                      {rows.map(({ row: [k, v], i }) => {
                        const used = orders.filter((o) => o.stt === k).length
                        const detail = [waitingOf(k)?.retired ? 'Retired' : '', lineDetail(where[k]), used ? (k === 'sent' ? `${used} delivered` : `${used} order${used === 1 ? '' : 's'} here now`) : '']
                          .filter(Boolean)
                          .join(' · ')
                        return (
                          <ListItem
                            key={k}
                            icon={<span className="block h-3 w-3 rounded-xs" style={{ background: v[1] }} aria-hidden="true" />}
                            title={v[0]}
                            detail={detail || undefined}
                            right={
                              <RowActions
                                name={v[0]}
                                actions={
                                  server
                                    ? [{ label: 'Edit', refused: held, onSelect: () => editStatus(k) }]
                                    : [
                                        ...moveActions(v[0], i, statuses.length, (dir) => refuse(moveStatus(me, k, dir))),
                                        { label: 'Edit', refused: held, onSelect: () => editStatus(k) },
                                        ...(waitingOf(k)
                                          ? [
                                              waitingOf(k)?.retired
                                                ? { label: 'Reactivate', refused: held, onSelect: () => refuse(retireStatus(me, k, false)) }
                                                : { label: 'Retire', refused: held, onSelect: () => retire(k, v[0]) },
                                            ]
                                          : []),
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
                On the server: names, pause and reason rules change here; adding, order and colours do not.
              </Note>
            ) : null}

            {wfBook.server && !wf.server ? (
              <Banner tone="info" top={24}>
                {rules.lock}
              </Banner>
            ) : (
              <>
                <WaitingRules wf={wf} draft={rules.draft} onChange={rules.set} open={(code) => openOn(statusKey(code))} />
                <StageAccessGrid wf={wf} draft={rules.draft} onChange={rules.set} />
                <QcWords wf={wf} draft={rules.draft} onChange={rules.set} />
              </>
            )}

          </>
        ) : (
          <Card>
            <CardHead title="Names used across the product" />
            <CardBody>
              <Note bottom={14}>
                Renaming here renames it everywhere.
                {server ? ' Status names change on the Stages tab.' : ''}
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
            </CardBody>
          </Card>
        )}
      <DraftBar drafts={[rules.handle]} busy={rules.saving} onSaved={() => toast({ title: 'Workflow saved' })} />
    </>
  )
}
