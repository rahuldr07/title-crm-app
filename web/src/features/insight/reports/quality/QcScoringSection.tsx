import { useSession } from '@/domain/auth/SessionProvider'
import { useWorkflow } from '@/domain/company/workflow'
import { useWorkflowBook } from '@/domain/company/workflowBook'
import { setQcRule, useQcRules } from '@/domain/quality/qcRules'
import { useDraft } from '@/shared/hooks/useDraft'
import { useWorkflowRules } from '@/shared/hooks/useWorkflowRules'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { DraftBar } from '@/shared/ui/DraftBar'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { QcScoringConfig } from './QcScoringConfig'
import { QcWords } from './QcWords'

function QcScoring() {
  const { me } = useSession()
  const { toast } = useUi()
  const wf = useWorkflow()
  const book = useWorkflowBook()
  const words = useWorkflowRules(wf)
  const rules = useQcRules()
  const on = useDraft<Record<string, boolean>>(Object.fromEntries(rules.map((r) => [r.k, r.on])), (key, value) => setQcRule(me, key, value))

  return (
    <>
      {book.server && !wf.server ? (
        <Banner tone="info" margin={0}>
          {words.lock}
        </Banner>
      ) : (
        <QcWords
          wf={wf}
          draft={words.draft}
          onChange={words.set}
          actions={
            words.draft ? (
              <Btn size="sm" variant="outline" onClick={words.close} {...blockedBy(words.count > 0 && 'Save or discard the changes first.')}>
                Done
              </Btn>
            ) : (
              <Btn size="sm" variant="outline" onClick={words.edit} {...blockedBy(words.lock)}>
                Edit the words
              </Btn>
            )
          }
        />
      )}
      <QcScoringConfig rules={rules} on={on.value} onRule={on.set} />
      <DraftBar drafts={[words.handle, on]} busy={words.saving} onSaved={() => toast({ title: 'QC scoring saved' })} />
    </>
  )
}

export default function QcScoringSection() {
  return (
    <RequireCap cap="all">
      <QcScoring />
    </RequireCap>
  )
}
