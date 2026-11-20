import { STAGE_CODES } from '@/data/workflow'
import type { Workflow } from '@/domain/company/workflow'
import { useDepartments } from '@/domain/company/departments'
import { useStageName } from '@/domain/company/naming'
import { stageLabel } from '@/domain/orders/stageLabel'
import type { ReactNode } from 'react'
import { Card } from '@/shared/ui/Card'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Seg'
import { setAccess, type Access, type Draft } from '@/domain/company/workflowDraft'

const ACCESS: readonly (readonly [Access | 'none', string])[] = [
  ['works', 'Works'],
  ['sees', 'Sees'],
  ['none', 'None'],
]

export function StageAccessGrid({ wf, draft, onChange, actions }: { wf: Workflow; draft: Draft | null; onChange: (d: Draft) => void; actions: ReactNode }) {
  const stageName = useStageName()
  const depts = useDepartments()
  const shown = draft ?? wf
  return (
    <SettingsSection title="Departments on each stage" sub="The same choice as in each stage above, for every stage at once." actions={actions}>
      <Card padded>
        <Note bottom={12}>
          Works: its people can be given the stage. Sees: its people see orders on the stage and follow its workers on Team. Each stage needs a department that works it.
        </Note>
        <MatrixTable label="Which department works or sees each stage" min={720}>
          <thead>
            <tr>
              <Th>Department</Th>
              {STAGE_CODES.map((stage) => (
                <Th key={stage}>{stageName(stageLabel(stage))}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {depts.map((d) => (
              <tr key={d.id}>
                <Th scope="row">{stageName(d.n)}</Th>
                {STAGE_CODES.map((stage) => {
                  const access = shown.access.find((a) => a.stage === stage && a.department === d.id)?.access ?? 'none'
                  return (
                    <td key={stage}>
                      {draft ? (
                        <Seg
                          label={`${stageName(d.n)} at ${stageName(stageLabel(stage))}`}
                          value={access}
                          options={ACCESS}
                          onChange={(v) => onChange(setAccess(draft, d.id, stage, v === 'none' ? null : v))}
                        />
                      ) : (
                        ACCESS.find(([k]) => k === access)?.[1]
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
