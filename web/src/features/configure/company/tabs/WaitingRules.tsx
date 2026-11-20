import { STAGE_CODES, type WaitWho, type WaitingOn } from '@/data/workflow'
import type { Workflow } from '@/domain/company/workflow'
import { useStageName } from '@/domain/company/naming'
import { stageLabel } from '@/domain/orders/stageLabel'
import { Btn } from '@/shared/ui/Button'
import type { ReactNode } from 'react'
import { Card } from '@/shared/ui/Card'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { Checkbox, Select } from '@/shared/ui/Controls'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Seg'
import { setStatus, setWait, type Draft } from '@/domain/company/workflowDraft'

const WAITS_ON: readonly (readonly [WaitingOn | 'none', string])[] = [
  ['client', 'Client'],
  ['county', 'County'],
  ['lead', 'Lead'],
  ['none', 'Nobody named'],
]

const WHO: readonly (readonly [WaitWho | 'leads', string])[] = [
  ['holder', 'Holder'],
  ['department', 'Department'],
  ['leads', 'Leads only'],
]

const whoText = (who: WaitWho | undefined) => WHO.find(([k]) => k === (who ?? 'leads'))?.[1]

export function WaitingRules({ wf, draft, onChange, open, actions }: { wf: Workflow; draft: Draft | null; onChange: (d: Draft) => void; open: (code: string) => number; actions: ReactNode }) {
  const stageName = useStageName()
  const shown = draft ?? wf
  return (
    <SettingsSection title="Waiting statuses" sub="For each wait: whether it asks for a reason, who it waits on, and who may set and lift it at each stage." actions={actions}>
      <Card padded>
        <MatrixTable label="Waiting statuses">
          <thead>
            <tr>
              <Th>Status</Th>
              <Th>Reason</Th>
              <Th>Waits on</Th>
              <Th num>Open orders</Th>
              {draft ? (
                <Th>
                  <span className="sr-only">Action</span>
                </Th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {shown.statuses.map((s) => (
              <tr key={s.code}>
                <td>
                  <b>{s.name}</b>
                  {s.retired ? <div className="text-13">Retired</div> : null}
                </td>
                <td>
                  {draft ? (
                    <Checkbox label={`${s.name} needs a reason`} checked={s.needsReason} onChange={(e) => onChange(setStatus(draft, s.code, { needsReason: e.target.checked }))} />
                  ) : s.needsReason ? (
                    'Required'
                  ) : (
                    'Optional'
                  )}
                </td>
                <td>
                  {draft ? (
                    <Select
                      label={`${s.name} waits on`}
                      value={s.waitingOn ?? 'none'}
                      options={WAITS_ON}
                      onChange={(v) => onChange(setStatus(draft, s.code, { waitingOn: v === 'none' ? null : v }))}
                    />
                  ) : (
                    WAITS_ON.find(([k]) => k === (s.waitingOn ?? 'none'))?.[1]
                  )}
                </td>
                <td className="text-right tabular-nums">
                  {open(s.code)}
                </td>
                {draft ? (
                  <td>
                    <Btn size="sm" variant="outline" onClick={() => onChange(setStatus(draft, s.code, { retired: !s.retired }))}>
                      {s.retired ? 'Reactivate' : 'Retire'}
                    </Btn>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </MatrixTable>
        <Note top={16} bottom={8}>
          Who may set and lift each status at each stage. Leads may always set any active status. A retired status keeps its cells, so reactivating it brings them back.
        </Note>
        <MatrixTable label="Who may set each waiting status" min={720}>
          <thead>
            <tr>
              <Th>Status</Th>
              {STAGE_CODES.map((stage) => (
                <Th key={stage}>{stageName(stageLabel(stage))}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.statuses.map((s) => (
              <tr key={s.code}>
                <Th scope="row">{s.name}</Th>
                {STAGE_CODES.map((stage) => {
                  const who = shown.waits[stage]?.[s.code]
                  return (
                    <td key={stage}>
                      {draft ? (
                        <Seg
                          label={`${s.name} at ${stageName(stageLabel(stage))}`}
                          value={who ?? 'leads'}
                          options={WHO}
                          onChange={(v) => onChange(setWait(draft, s.code, stage, v === 'leads' ? null : v))}
                        />
                      ) : (
                        whoText(who)
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </Card>
    </SettingsSection>
  )
}
