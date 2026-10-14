import { describe, expect, it, vi } from 'vitest'
import { guarded } from '@/domain/people/stepUp'
import { AppError } from '@/shared/lib/errors'
import { createModalSlot, type ModalSpec } from '@/shared/ui/modalSlot'

const spec = (over: Partial<ModalSpec> = {}): ModalSpec => ({ title: 'Confirm it is you', body: null, ...over })

const confirmThrough = (slot: ReturnType<typeof createModalSlot>) =>
  new Promise<boolean>((resolve) => {
    slot.open(spec({ onClose: () => resolve(false) }))
  })

describe('modal slot', () => {
  it('settles a waiting confirm as false when the dialog is dismissed', async () => {
    const shown = vi.fn()
    const slot = createModalSlot(shown)
    const waiting = confirmThrough(slot)
    slot.close()
    await expect(waiting).resolves.toBe(false)
    expect(shown).toHaveBeenLastCalledWith(null)
    expect(slot.current()).toBeNull()
  })

  it('lets a confirmed dialog settle true before it closes, and the close does not undo it', async () => {
    const slot = createModalSlot(() => undefined)
    const waiting = new Promise<boolean>((resolve) => {
      slot.open(spec({ onClose: () => resolve(false) }))
      resolve(true)
      slot.close()
    })
    await expect(waiting).resolves.toBe(true)
  })

  it('settles the dialog it replaces, once', () => {
    const slot = createModalSlot(() => undefined)
    const first = vi.fn()
    slot.open(spec({ onClose: first }))
    slot.open(spec({ title: 'Another' }))
    slot.close()
    slot.close()
    expect(first).toHaveBeenCalledTimes(1)
  })

  it('runs the close hook once however many times close is called', () => {
    const slot = createModalSlot(() => undefined)
    const hook = vi.fn()
    slot.open(spec({ onClose: hook }))
    slot.close()
    slot.close()
    expect(hook).toHaveBeenCalledTimes(1)
  })
})

describe('step-up guard', () => {
  const stepUp = () => new AppError('unauthorized', 'x', 401, { code: 'auth.step_up_required' })

  it('retries once after the person confirms', async () => {
    const run = vi.fn().mockRejectedValueOnce(stepUp()).mockResolvedValueOnce('shown')
    await expect(guarded(() => Promise.resolve(true), () => Promise.resolve(), run)).resolves.toBe('shown')
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('rethrows the refusal when the dialog is dismissed, without retrying', async () => {
    const slot = createModalSlot(() => undefined)
    const run = vi.fn().mockRejectedValue(stepUp())
    const pending = guarded(() => confirmThrough(slot), () => Promise.resolve(), run)
    await vi.waitFor(() => expect(slot.current()).not.toBeNull())
    slot.close()
    await expect(pending).rejects.toBeInstanceOf(AppError)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('does not ask for any other failure', async () => {
    const confirm = vi.fn()
    await expect(guarded(confirm, () => Promise.resolve(), () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    expect(confirm).not.toHaveBeenCalled()
  })
})
