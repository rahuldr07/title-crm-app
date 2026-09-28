import { use, useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { ModalGuard, useUi } from '@/shared/ui/UiProvider'
import { now } from '@/shared/lib/clock'
import { refusalCount } from './useFormAlert'

export function useUnsavedGuard<I extends FieldValues, O extends FieldValues>(form: UseFormReturn<I, unknown, O>, on: boolean) {
  const { isDirty } = form.formState
  const { confirmLeave } = useUi()
  const guardRef = use(ModalGuard)
  const dirty = useRef(isDirty)
  const quiet = useRef(false)
  const [savedAt, setSavedAt] = useState<Date | null>(null)

  useEffect(() => {
    dirty.current = isDirty
    if (!isDirty) quiet.current = false
  })

  const unsaved = useCallback(() => dirty.current && !quiet.current, [])
  const shouldBlockFn = useCallback(
    () => (unsaved() ? confirmLeave().then((leave) => !leave) : false),
    [unsaved, confirmLeave],
  )
  useBlocker({ shouldBlockFn, enableBeforeUnload: unsaved, disabled: !on })

  useEffect(() => {
    if (!guardRef || !on) return
    guardRef.current = unsaved
    return () => {
      if (guardRef.current === unsaved) guardRef.current = null
    }
  }, [guardRef, unsaved, on])

  const saving = (onSubmit: (values: O) => void) => (values: O) => {
    const before = refusalCount()
    let saved = false
    quiet.current = true
    try {
      onSubmit(values)
      saved = refusalCount() === before
    } finally {
      quiet.current = saved
    }
    if (!saved) return
    form.reset(form.getValues())
    setSavedAt(now())
  }

  return { unsaved: isDirty, savedAt, saving }
}
