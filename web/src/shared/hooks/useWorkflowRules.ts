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
import { changes, draftOf, type Draft } from '@/domain/company/workflowDraft'

const DOING = 'Changing the workflow'

const STALE = 'Someone else saved the workflow first; open the editor again to see their changes.'

export function useWorkflowRules(wf: Workflow) {
  const { me } = useSession()
  const { toast } = useUi()
  const book = useWorkflowBook()
  const writes = useWorkflowWrites()
  const [held, setHeld] = useState<{ draft: Draft; version: number } | null>(null)
  const draft = held?.draft ?? null
  const [fault, setFault] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const lock = book.server
    ? !book.view
      ? deniedByServer('Reading the workflow', 'orders.view')
      : book.unread
      ? 'The workflow could not be read from the server, so changes here are off. Reload to try again.'
      : !wf.server
        ? 'The workflow is still being read from the server.'
        : book.manage
          ? null
          : deniedByServer(DOING, 'settings.workflow.manage')
    : refusal(me, WORKFLOW_EDITOR, DOING)

  const count = draft ? changes(draft, wf) : 0
  const close = () => {
    setHeld(null)
    setFault(null)
  }

  const save = (): boolean => {
    if (!held) return true
    if (saving) return false
    if (!book.server) {
      const stale = held.version !== wf.version
      const refused = stale ? STALE : saveWorkflow(me, held.draft, wf)
      setFault(refused)
      if (!refused || stale) setHeld(null)
      return !refused
    }
    const refused = lock ?? draftRefusal(held.draft, wf)
    setFault(refused)
    if (refused) return false
    setSaving(true)
    void writes.save(held.draft, held.version).then(({ error, stale }) => {
      setSaving(false)
      setFault(error)
      if (!error || stale) setHeld(null)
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
    saving,
    close,
    edit: () => {
      setFault(null)
      setHeld({ draft: draftOf(wf), version: wf.version })
    },
    set: (d: Draft) => setHeld((h) => (h ? { ...h, draft: d } : h)),
    change: (f: (d: Draft) => Draft) => {
      setFault(null)
      setHeld((h) => ({ draft: f(h?.draft ?? draftOf(wf)), version: h?.version ?? wf.version }))
    },
  }
}
