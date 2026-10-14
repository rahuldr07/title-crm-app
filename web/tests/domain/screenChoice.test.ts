import { describe, expect, it } from 'vitest'
import { screenChoice } from '@/domain/auth/screenChoice'

const base = { held: ['pricing', 'invoices.view'], needs: ['invoices.view'], connected: false }

describe('which screen a route shows', () => {
  it('shows the seed screen only when the account is not on the server', () => {
    expect(screenChoice({ ...base, authority: 'seed' })).toEqual({ kind: 'seed' })
  })

  it('waits for the server instead of showing seed data while the first read is pending', () => {
    expect(screenChoice({ ...base, authority: 'server', connected: false })).toEqual({ kind: 'loading' })
  })

  it('shows the server screen once it is connected', () => {
    expect(screenChoice({ ...base, authority: 'server', connected: true })).toEqual({ kind: 'server' })
  })

  it('refuses an account that holds pricing but not the view capability, never falling back to seed', () => {
    expect(screenChoice({ authority: 'server', held: ['pricing'], needs: ['invoices.view'], connected: false })).toEqual({ kind: 'refused', needs: ['invoices.view'] })
    expect(screenChoice({ authority: 'server', held: ['pricing'], needs: ['leads.view'], connected: false })).toEqual({ kind: 'refused', needs: ['leads.view'] })
  })
})
