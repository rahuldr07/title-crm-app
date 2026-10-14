import type { RequestKindCode, RequestStatusCode, RetentionKind } from './privacy.api'

export const RETENTION_NAME: Record<RetentionKind, string> = {
  security_events: 'Security events',
  audit_log: 'Audit log',
  auth_emails: 'Sign-in emails',
  login_challenges: 'Sign-in challenges',
  account_links: 'Invite and reset links',
  notifications: 'Notifications',
  inbound_email: 'Inbound email',
}

export const REQUEST_NAME: Record<RequestKindCode, string> = {
  access: 'Copy of my data',
  correction: 'Correct my data',
  erasure: 'Erase my data',
}

export const STATUS_NAME: Record<RequestStatusCode, string> = {
  open: 'Open',
  completed: 'Completed',
  refused: 'Refused',
  cancelled: 'Cancelled',
}

export const retentionProblem = (value: string, minimum: number): string | null => {
  const n = Number(value)
  if (!/^[0-9]+$/.test(value.trim())) return 'Enter a whole number of days.'
  if (n < minimum) return `The least that can be kept is ${minimum} days.`
  if (n > 3650) return 'That is longer than ten years (3650 days).'
  return null
}
