import { describe, expect, it } from 'vitest'
import { retentionProblem } from '@/domain/privacy/privacy.text'
import { provisionProblem } from '@/domain/platform/provision'
import { KIND_ICON, noticeFrom } from '@/domain/notifications/notifications.map'

describe('retention days', () => {
  it('refuses below the minimum, non-numbers and over ten years', () => {
    expect(retentionProblem('30', 90)).toMatch(/90/)
    expect(retentionProblem('abc', 90)).toMatch(/whole number/)
    expect(retentionProblem('4000', 90)).toMatch(/3650/)
    expect(retentionProblem('365', 90)).toBeNull()
  })
})

describe('provisioning a company', () => {
  const ok = { slug: 'harbor-2', name: 'Harbor', admin_email: 'a@b.co', admin_name: 'Ann' }
  it('accepts a complete form and names the first problem otherwise', () => {
    expect(provisionProblem(ok)).toBeNull()
    expect(provisionProblem({ ...ok, slug: 'Bad Slug' })).toMatch(/address name/)
    expect(provisionProblem({ ...ok, admin_email: 'nope' })).toMatch(/email/)
  })
})

describe('security alerts in notifications', () => {
  it('has an icon and maps like any other kind', () => {
    expect(KIND_ICON.security_alert).toBeTruthy()
    const n = noticeFrom({ id: '1', kind: 'security_alert', title: 'New sign-in', body: 'x', link: '/security', read_at: null, created_at: '2026-10-14T09:30:00Z' })
    expect(n.go).toBe('security')
  })
})
