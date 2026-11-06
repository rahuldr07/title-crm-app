import { describe, expect, it, vi } from 'vitest'
import { createToast, isRefusal } from '@/shared/ui/toasts'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { refusal } from '@/domain/auth/permissions'

interface Shown {
  id: number
  spec: ToastSpec
  forget: () => void
}

function rig() {
  const shown: Shown[] = []
  let release: (() => void) | undefined
  let fail: ((e: unknown) => void) | undefined
  const gate = new Promise<{ showInk: (id: number, spec: ToastSpec, forget: () => void) => void }>((resolve, reject) => {
    release = () => resolve({ showInk: (id, spec, forget) => void shown.push({ id, spec, forget }) })
    fail = reject
  })
  return { shown, toast: createToast(() => gate), release: () => release?.(), fail: (e: unknown) => fail?.(e) }
}

const settle = () => new Promise<void>((r) => setTimeout(r, 0))

describe('toast queue', () => {
  it('shows a toast queued before the toaster loaded', async () => {
    const { shown, toast, release } = rig()
    toast('Saved')
    expect(shown).toHaveLength(0)
    release()
    await settle()
    expect(shown.map((s) => s.spec.title)).toEqual(['Saved'])
  })

  it('replaces the loading toast in place when work succeeds', async () => {
    const { shown, toast, release } = rig()
    release()
    await toast.promise(Promise.resolve(3), { loading: 'Working', success: (n) => `Done ${n}`, error: () => 'Failed' })
    await settle()
    expect(shown.map((s) => [s.spec.tone, s.spec.title])).toEqual([['loading', 'Working'], ['ok', 'Done 3']])
    expect(shown[0]!.id).toBe(shown[1]!.id)
  })

  it('replaces the loading toast in place when work fails', async () => {
    const { shown, toast, release } = rig()
    release()
    await toast.promise(Promise.reject(new Error('no')), { loading: 'Working', success: () => 'Done', error: () => 'Failed' }).catch(() => undefined)
    await settle()
    expect(shown.map((s) => [s.spec.tone, s.spec.title])).toEqual([['loading', 'Working'], ['err', 'Failed']])
    expect(shown[0]!.id).toBe(shown[1]!.id)
  })

  it('shows a new error toast when the loading toast was dismissed before the work failed', async () => {
    const { shown, toast, release } = rig()
    release()
    let fail: (e: unknown) => void = () => undefined
    const work = toast.promise(new Promise((_, reject) => (fail = reject)), { loading: 'Working', success: () => 'Done', error: () => 'Failed' })
    await settle()
    shown[0]!.forget()
    fail(new Error('no'))
    await work.catch(() => undefined)
    await settle()
    expect(shown.map((s) => [s.spec.tone, s.spec.title])).toEqual([['loading', 'Working'], ['err', 'Failed']])
    expect(shown[1]!.id).not.toBe(shown[0]!.id)
  })

  it('drops the spec and logs when the toaster fails to load', async () => {
    const { shown, toast, fail } = rig()
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    toast('Lost')
    fail(new Error('chunk'))
    await settle()
    expect(shown).toHaveLength(0)
    quiet.mockRestore()
  })

  it('bounds the queue while loading', async () => {
    const { shown, toast, release } = rig()
    for (let i = 0; i < 50; i++) toast(`n${i}`)
    release()
    await settle()
    expect(shown.length).toBeLessThanOrEqual(20)
  })
})

describe('refusal guard', () => {
  it('recognises the fixed capability phrase', () => {
    const text = refusal({ id: 'x', n: 'X', r: 'nobody' } as never, 'pricing', 'Seeing prices')
    expect(text && isRefusal({ title: text })).toBe(true)
    expect(isRefusal({ title: 'Saved', text: 'Applied in full.' })).toBe(false)
  })

  it('throws in dev rather than toasting a refusal', () => {
    const { toast } = rig()
    expect(() => toast('Assigning work needs the “assign” capability, and the role does not have it.')).toThrow()
  })
})

describe('clearing the toaster', () => {
  it('drops every toast, so no Undo outlives the person who made it', async () => {
    const cleared = vi.fn()
    const shown: number[] = []
    const toast = createToast(() => Promise.resolve({ showInk: (id: number) => void shown.push(id), clearInk: cleared }))
    let finish: (() => void) | undefined
    const work = new Promise<void>((r) => (finish = r))
    void toast.promise(work, { loading: 'Working', success: () => 'Done', error: () => 'Failed' })
    await settle()
    toast.clear()
    await settle()
    expect(cleared).toHaveBeenCalledTimes(1)
    finish?.()
    await settle()
    expect(shown).toHaveLength(1)
  })
})
