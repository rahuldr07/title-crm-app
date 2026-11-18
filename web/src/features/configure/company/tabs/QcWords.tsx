import type { Workflow } from '@/domain/company/workflow'
import { useQualitySettings } from '@/domain/quality/useQualityServer'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Input } from '@/shared/ui/Controls'
import { Field, Fields } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { setWord, type Draft } from './workflowDraft'

export function QcWords({ wf, draft, onChange }: { wf: Workflow; draft: Draft | null; onChange: (d: Draft) => void }) {
  const { defectAt } = useQualitySettings()
  const shown = draft ?? wf
  return (
    <Card top={24}>
      <CardHead title="QC" />
      <CardBody>
        {draft ? (
          <Fields>
            {draft.scale.map((w, i) => (
              <Field key={i} label={`Score ${i + 1}`}>
                <Input field id={`qc-word-${i}`} maxLength={30} value={w} onChange={(e) => onChange(setWord(draft, i, e.target.value))} />
              </Field>
            ))}
          </Fields>
        ) : (
          <ol className="grid gap-1">
            {shown.scale.map((w, i) => (
              <li key={i}>
                <span className="tabular-nums">{i + 1}</span> · {w}
              </li>
            ))}
          </ol>
        )}
        <Note top={16}>
          The scale is 1 to 5 and 1 is the worst. A score of {defectAt} or under is a defect, and a defect needs “What was wrong: field and page”. The words can be renamed;
          the scale and the sentence rule are fixed.
        </Note>
      </CardBody>
    </Card>
  )
}
