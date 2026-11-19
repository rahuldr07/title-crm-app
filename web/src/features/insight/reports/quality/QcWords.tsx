import type { ReactNode } from 'react'
import type { Workflow } from '@/domain/company/workflow'
import { setWord, type Draft } from '@/domain/company/workflowDraft'
import { QC_SCALE } from '@/domain/quality/quality'
import { scoreWord } from '@/domain/quality/quality.map'
import { useQualitySettings } from '@/domain/quality/useQualityServer'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Input } from '@/shared/ui/Controls'
import { Field, Fields } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { SettingsSection } from '@/shared/ui/SettingsLayout'

export function QcWords({ wf, draft, onChange, actions }: { wf: Workflow; draft: Draft | null; onChange: (d: Draft) => void; actions: ReactNode }) {
  const { defectAt } = useQualitySettings()
  return (
    <SettingsSection title="The scale" sub="1 is the worst outcome and 5 the best, so the word is shown beside the number everywhere it appears." actions={actions}>
      <Card padded>
        {draft ? (
          <Fields>
            {draft.scale.map((w, i) => (
              <Field key={i} label={`Score ${i + 1}`}>
                <Input field id={`qc-word-${i}`} maxLength={30} value={w} onChange={(e) => onChange(setWord(draft, i, e.target.value))} />
              </Field>
            ))}
          </Fields>
        ) : (
          <div className="grid gap-2">
            {QC_SCALE.map(([score, , kind]) => (
              <Inline key={score} gap={12} className="rounded-ctl border border-border bg-surface2 px-3 py-2.5">
                <Chip kind={kind}>
                  {score} · {scoreWord(score, wf.scale)}
                </Chip>
                <span className="ml-auto text-13 text-foreground">{score === 1 ? 'blocks delivery until resolved' : score <= 3 ? 'logged as a defect' : 'passes'}</span>
              </Inline>
            ))}
          </div>
        )}
        <Note top={16}>
          A score of {defectAt} or under is a defect, and a defect needs “What was wrong: field and page”. The words can be renamed; the scale and the sentence rule are fixed.
        </Note>
      </Card>
    </SettingsSection>
  )
}
