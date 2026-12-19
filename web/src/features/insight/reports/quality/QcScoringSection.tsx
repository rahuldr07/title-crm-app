import { useSession } from '@/domain/auth/SessionProvider'
import { useVariant } from '@/shared/lib/appearance'
import { useWorkflow } from '@/domain/company/workflow'
import { useWorkflowBook } from '@/domain/company/workflowBook'
import { setQcRule, useQcRules } from '@/domain/quality/qcRules'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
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
  const reference = useVariant() === 'reference'
  const { me } = useSession()
  const { toast } = useUi()
  const wf = useWorkflow()
  const book = useWorkflowBook()
  const words = useWorkflowRules(wf)
  const rules = useQcRules()
  const [fault, refuse] = useRefusal()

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
      <Fault text={fault} />
      <QcScoringConfig
        rules={rules}
        onRule={(rule, on) => {
          if (refuse(setQcRule(me, rule.k, on))) toast({ title: on ? 'Rule turned on' : 'Rule turned off', rec: rule.n })
        }}
      />
      <DraftBar drafts={[words.handle]} busy={words.saving} onSaved={() => toast({ title: reference ? 'Quality check scoring saved' : 'QC scoring saved' })} />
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
