import { Refusal } from '@/shared/lib/refusal'
import { moveStatus, retireStatus, useStatuses } from '@/domain/company/statuses'
import { Btn } from '@/shared/ui/Button'
import { RowActions, moveActions } from '@/shared/ui/RowActions'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { Status } from '@/shared/ui/Chip'
import { useDraft } from '@/shared/hooks/useDraft'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { StatusForm } from '@/features/configure/company/forms/StatusForm'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { setNaming, useNaming, useStageName } from '@/domain/company/naming'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Input } from '@/shared/ui/Input'
import { useBook } from '@/domain/clients/clientBook'
import { useDepartments } from '@/domain/company/departments'
import { useClock } from '@/domain/assignment/turnaround'
import { whereText, workflowLine } from '@/domain/company/workflowLine'
import { LINE_GROUPS, lineDetail, lineGroup, type LineGroup } from '@/features/configure/company/workflowGroups'
import { statusKey } from '@/domain/clients/clients.map'
import { useWorkflow } from '@/domain/company/workflow'
import { useWorkflowRules } from '@/shared/hooks/useWorkflowRules'
import { useWorkflowBook } from '@/domain/company/workflowBook'
import { Banner } from '@/shared/ui/Banner'
import { DraftBar } from '@/shared/ui/DraftBar'
import { blockedBy } from '@/shared/lib/buttonProps'
import { WaitingRules } from './WaitingRules'
import { StageAccessGrid } from './StageAccessGrid'
import { WorkflowMap } from './WorkflowMap'
import { renames, workflowChanges } from '@/features/configure/company/workflowChanges'
import { stageLabel } from '@/domain/orders/stageLabel'

const GROUP_SUBS: Record<LineGroup, string> = {
  main: 'Every status an order can show on the line, in order. Add, rename, recolour or retire one here.',
  branch: 'Where an order waits off the main line until someone lifts it.',
  off: 'Statuses no step of the line uses.',
}

const OPEN_COUNTS = viewQuery('open', { limit: 1, counts: true })

const ALL_COUNTS = viewQuery('all', { limit: 1, counts: true })

export function WorkflowTab() {
  const { me } = useSession()
  const [fault, refuse] = useRefusal()
  const { openModal, closeModal, closeAll, toast } = useUi()
  const ask = useConfirm()
  const statuses = useStatuses()
  const openCounts = useOrdersList(OPEN_COUNTS, { queue: false, grows: false, filtered: false }).counts?.stage
  const allCounts = useOrdersList(ALL_COUNTS, { queue: false, grows: false, filtered: false }).counts?.stage
  const naming = useNaming()
  const { server } = useBook()
  const depts = useDepartments()
  const clock = useClock()
  const where = workflowLine(statuses, depts, naming, clock)
  const wf = useWorkflow()
  const rules = useWorkflowRules(wf)
  const wfBook = useWorkflowBook()
  const held = rules.draft ? 'Save or discard the rule changes first.' : null
  const waitingOf = (k: string) => wf.statuses.find((s) => statusKey(s.code) === k)
  const names = useDraft<Record<string, string>>(Object.fromEntries(naming.map((r) => [r.concept, r.name])), (concept, name) => setNaming(me, concept, name))
  const stageName = useStageName()
  const changed = rules.draft ? workflowChanges(rules.draft, wf, (st) => stageName(stageLabel(st)), (id) => stageName(depts.find((d) => d.id === id)?.n ?? id)) : []
  const preview = [...changed.map((c) => c.text), ...renames(names.value, naming)]
  const editRules = rules.draft ? (
    <Btn size="sm" variant="outline" onClick={rules.close} {...blockedBy(rules.count > 0 && 'Save or discard the changes first.')}>
      Done
    </Btn>
  ) : (
    <Btn size="sm" variant="outline" onClick={rules.edit} {...blockedBy(rules.lock)}>
      Edit rules
    </Btn>
  )
  const openOn = (k: string) => openCounts?.[k] ?? 0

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
        allCounts?.[k] ?? 0,
      ]),
    ])

  return (
    <>
      <Fault text={fault} />
      <WorkflowMap
        wf={wf}
        draft={rules.draft}
        lock={rules.lock}
        change={rules.change}
        changes={changed}
        naming={naming}
        names={names}
        rename={server ? (k) => editStatus(k) : null}
        sent={statuses.find(([k]) => k === 'sent')?.[1][0] ?? 'Sent'}
      />
      {LINE_GROUPS.map(([g, heading]) => {
        const rows = statuses.map((row, i) => ({ row, i })).filter(({ row: [k] }) => lineGroup(where[k]) === g)
        if (!rows.length && g !== 'main') return null
        return (
          <SettingsSection
            key={g}
            title={heading}
            sub={GROUP_SUBS[g]}
            actions={
              g === 'main' ? (
                <>
                  <Btn
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const out = exportStatuses()
                      toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} statuses` })
                    }}
                  >
                    Export
                  </Btn>
                  <Btn size="sm" variant="outline" disabled={server} why="Statuses are not on the server yet, so they cannot be changed here." onClick={() => editStatus()}>
                    ＋ Add status
                  </Btn>
                </>
              ) : undefined
            }
          >
            <Card>
              <List bare>
                {rows.map(({ row: [k, v], i }) => {
                  const used = allCounts?.[k] ?? 0
                  const detail = [waitingOf(k)?.retired ? 'Retired' : '', lineDetail(where[k]), used ? (k === 'sent' ? `${used} delivered` : `${used} order${used === 1 ? '' : 's'} here now`) : '']
                    .filter(Boolean)
                    .join(' · ')
                  return (
                    <ListItem
                      key={k}
                      title={<Status code={k} />}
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
            </Card>
          </SettingsSection>
        )
      })}

      {server ? <Note margin={0}>On the server: names, pause and reason rules change here; adding, order and colours do not.</Note> : null}

      {wfBook.server && !wf.server ? (
        <Banner tone="info">{rules.lock}</Banner>
      ) : (
        <>
          <WaitingRules wf={wf} draft={rules.draft} onChange={rules.set} open={(code) => openOn(statusKey(code))} actions={editRules} />
          <StageAccessGrid wf={wf} draft={rules.draft} onChange={rules.set} actions={editRules} />
        </>
      )}

      <SettingsSection title="Names used across the product" sub={`Renaming here renames it everywhere.${server ? ' A status is renamed from its own row above.' : ''}`}>
        <Card padded>
          <MatrixTable label="Names used across the product" min={640}>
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
                      style={{ minWidth: 144, maxWidth: 190 }}
                      label={`Display name for ${r.concept}`}
                      disabled={server && r.status !== null}
                      value={names.value[r.concept] ?? ''}
                      onChange={(e) => names.set(r.concept, e.target.value)}
                    />
                  </td>
                  <td className="font-mono tabular-nums">{r.short}</td>
                  <td>{r.used}</td>
                </tr>
              ))}
            </tbody>
          </MatrixTable>
        </Card>
      </SettingsSection>
      {preview.length ? (
        <SettingsSection title="Before you save" sub="What each change will do once saved. Discard leaves everything as it is.">
          <Card padded>
            <ul className="tf-flow__changes" aria-live="polite">
              {preview.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Card>
        </SettingsSection>
      ) : null}
      <DraftBar drafts={[rules.handle, names]} busy={rules.saving} onSaved={() => toast({ title: 'Workflow saved' })} />
    </>
  )
}
