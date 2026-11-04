import { useBlocker } from '@tanstack/react-router'
import type { DraftHandle } from '@/shared/hooks/useDraft'
import { unsavedLabel } from '@/shared/lib/draft'
import { Btn } from './Button'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useUi } from './UiProvider'

export function DraftBar({ drafts, onSaved }: { drafts: DraftHandle[]; onSaved?: () => void }) {
  const { confirmLeave } = useUi()
  const count = drafts.reduce((n, d) => n + d.count, 0)
  const fault = drafts.find((d) => d.fault)?.fault ?? null
  useBlocker({
    shouldBlockFn: () => (count > 0 ? confirmLeave().then((leave) => !leave) : false),
    enableBeforeUnload: () => count > 0,
    disabled: count === 0,
  })
  const save = () => {
    if (drafts.every((d) => d.save())) onSaved?.()
  }
  return (
    <div role="status" aria-live="polite" className={count || fault ? 'tf-savebar' : 'sr-only'}>
      {count || fault ? (
        <>
          <span className="grid gap-0.5">
            <b>{count ? unsavedLabel(count) : 'Nothing was saved'}</b>
            {fault ? <span role="alert" className="text-13">{fault}</span> : null}
          </span>
          <span className="flex gap-2">
            <Btn variant="inverse" size="sm" onClick={() => drafts.forEach((d) => d.discard())}>
              Discard
            </Btn>
            <Btn size="sm" onClick={save} {...blockedBy(!count && 'Nothing to save yet.')}>
              Save changes
            </Btn>
          </span>
        </>
      ) : null}
    </div>
  )
}
