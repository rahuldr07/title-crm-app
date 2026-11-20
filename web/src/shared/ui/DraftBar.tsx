import { useEffect, useId } from 'react'
import { useBlocker } from '@tanstack/react-router'
import type { DraftHandle } from '@/shared/hooks/useDraft'
import { holdUnsaved, releaseUnsaved, unsavedLabel } from '@/shared/lib/draft'
import { Btn } from './Button'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useUi } from './UiProvider'

export function DraftBar({ drafts, onSaved, busy = false }: { drafts: DraftHandle[]; onSaved?: () => void; busy?: boolean }) {
  const { confirmLeave, toast } = useUi()
  const count = drafts.reduce((n, d) => n + d.count, 0)
  const fault = drafts.find((d) => d.fault)?.fault ?? null
  const held = useId()
  useEffect(() => {
    holdUnsaved(held, count)
    return () => releaseUnsaved(held)
  }, [held, count])
  useBlocker({
    shouldBlockFn: () => (count > 0 ? confirmLeave().then((leave) => !leave) : false),
    enableBeforeUnload: () => count > 0,
    disabled: count === 0,
  })
  const save = () => {
    const dirty = drafts.filter((d) => d.count > 0)
    const saved = dirty.map((d) => d.save())
    if (saved.every((x) => x === true)) return onSaved?.()
    const wrote = saved.reduce<number>((n, x) => n + (typeof x === 'number' ? x : 0), 0)
    const left = saved.reduce<number>((n, x, i) => n + (typeof x === 'number' ? (dirty[i]?.count ?? 0) - x : 0), 0)
    if (wrote) toast({ title: wrote === 1 ? '1 change saved' : `${wrote} changes saved`, text: left === 1 ? 'The one refused is still in the draft.' : `The ${left} refused are still in the draft.` })
  }
  return (
    <div role="status" aria-live="polite" className={count || fault ? 'tf-savebar tf-savebar--draft' : 'sr-only'}>
      {count || fault ? (
        <>
          <span className="grid gap-0.5">
            <b>{count ? unsavedLabel(count) : 'Nothing was saved'}</b>
            {fault ? <span role="alert" className="text-13">{fault}</span> : null}
          </span>
          <span className="flex gap-2">
            <Btn variant="inverse" size="sm" onClick={() => drafts.forEach((d) => d.discard())} {...blockedBy(busy && 'The changes are being saved.')}>
              Discard
            </Btn>
            <Btn size="sm" onClick={save} busy={busy} {...blockedBy(!count && 'Nothing to save yet.')}>
              Save changes
            </Btn>
          </span>
        </>
      ) : null}
    </div>
  )
}
