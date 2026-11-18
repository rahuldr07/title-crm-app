import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { refusal } from '@/domain/auth/permissions'
import { deniedByServer } from '@/domain/auth/capWords'
import { WORKFLOW_EDITOR } from '@/domain/company/company'
import type { Workflow } from '@/domain/company/workflow'
import { useWorkflowBook } from '@/domain/company/workflowBook'
import { draftRefusal, saveWorkflow, useWorkflowWrites } from '@/domain/company/workflowSave'
import type { DraftHandle } from '@/shared/hooks/useDraft'
import { useUi } from '@/shared/ui/UiProvider'
import { changes, draftOf, type Draft } from './workflowDraft'

const DOING = 'Changing the workflow'

export function useWorkflowRules(wf: Workflow) {
  const { me } = useSession()
  const { toast } = useUi()
  const book = useWorkflowBook()
  const writes = useWorkflowWrites()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [fault, setFault] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const lock = book.server
    ? book.unread
      ? 'The workflow could not be read from the server, so changes here are off. Reload to try again.'
      : !wf.server
        ? 'The workflow is still being read from the server.'
        : book.manage
          ? null
          : deniedByServer(DOING, 'settings.workflow.manage')
    : refusal(me, WORKFLOW_EDITOR, DOING)

  const count = draft ? changes(draft, wf) : 0
  const close = () => {
    setDraft(null)
    setFault(null)
  }

  const save = (): boolean => {
    if (!draft || saving) return false
    if (!book.server) {
      const refused = saveWorkflow(me, draft, wf)
      setFault(refused)
      if (!refused) setDraft(null)
      return !refused
    }
    const refused = lock ?? draftRefusal(draft, wf)
    setFault(refused)
    if (refused) return false
    setSaving(true)
    void writes.save(draft, wf.version).then(({ error, stale }) => {
      setSaving(false)
      setFault(error)
      if (!error || stale) setDraft(null)
      if (!error) toast({ title: 'Workflow saved' })
    })
    return false
  }

  const handle: DraftHandle = { count, fault, save, discard: close }

  return {
    draft,
    count,
    lock,
    handle,
    close,
    edit: () => {
      setFault(null)
      setDraft(draftOf(wf))
    },
    set: (d: Draft) => setDraft(d),
  }
}
