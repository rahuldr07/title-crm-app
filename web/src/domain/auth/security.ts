import { currentDateFormat } from '@/shared/lib/format'
import type { SecurityEvent, Session } from './auth.api'

const IST = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function istInstant(iso: string): string {
  const parts = Object.fromEntries(IST.formatToParts(new Date(iso)).map((p) => [p.type, p.value]))
  const day = currentDateFormat() === 'DD/MM/YYYY' ? `${parts.day}/${parts.month}/${parts.year}` : `${parts.month}/${parts.day}/${parts.year}`
  return `${day} ${parts.hour}:${parts.minute} IST`
}

const METHOD: Record<string, string> = {
  password: 'Password',
  'password+totp': 'Password + authenticator',
  'password+passkey': 'Password + passkey',
  'password+recovery_code': 'Password + recovery code',
}

export const methodName = (method: string): string => METHOD[method] ?? method

export const sessionState = (s: Session): { text: string; tone: 'ok' | 'warn' | 'gr' } =>
  s.current ? { text: 'This device', tone: 'ok' } : s.locked ? { text: 'Locked, idle', tone: 'warn' } : { text: 'Active', tone: 'gr' }

const KINDS: Record<string, string> = {
  'session.issued': 'Signed in',
  'session.revoked': 'Session ended',
  'session.unlocked': 'Unlocked after being away',
  'session.unlock_failed': 'Wrong password while unlocking',
  'session.stepped_up': 'Confirmed identity',
  'session.step_up_failed': 'Failed identity check',
  'sessions.revoked_all': 'Signed out everywhere',
  'sessions.revoked_others': 'Signed out other devices',
  'sessions.revoked_by_admin': 'Signed out by an administrator',
  'sign_in.password_ok': 'Password accepted',
  'sign_in.failed': 'Wrong password',
  'sign_in.throttled': 'Sign-in held back after repeated failures',
  'sign_in.email_code_sent': 'Sign-in code emailed',
  'sign_in.second_factor_ok': 'Verification accepted',
  'sign_in.second_factor_failed': 'Wrong verification code',
  'sign_in.password_breached': 'Refused a breached password',
  'password.changed': 'Password changed',
  'password.reset': 'Password reset',
  'password.disabled': 'Password disabled after too many failures',
  'invite.created': 'Invited',
  'invite.accepted': 'Invite accepted',
  'link.sent': 'Email link sent',
  'sign_in_policy.changed': 'Sign-in policy changed',
}

const REASONS: Record<string, string> = {
  signed_out: 'signed out',
  signed_out_everywhere: 'signed out everywhere',
  signed_out_others: 'signed out from another device',
  revoked: 'ended from the device list',
  admin_revoked: 'ended by an administrator',
  credentials_changed: 'password or factors changed',
  replaced: 'a sixth sign-in replaced it',
  expired: 'expired',
  too_many_tries: 'too many wrong answers',
}

export function eventName(e: SecurityEvent): string {
  const base = KINDS[e.kind] ?? e.kind.replace(/[._]/g, ' ')
  const reason = typeof e.detail.reason === 'string' ? REASONS[e.detail.reason] : undefined
  return reason ? `${base} — ${reason}` : base
}

export const eventTone = (e: SecurityEvent): 'ok' | 'warn' | 'bad' | 'gr' =>
  /failed|throttled|breached|disabled/.test(e.kind) ? 'bad' : e.kind === 'session.issued' ? 'ok' : /revoked/.test(e.kind) ? 'warn' : 'gr'

export const KIND_FILTERS: readonly (readonly [string, string])[] = [
  ['', 'Every event'],
  ['sign_in.', 'Sign-in attempts'],
  ['session.', 'Sessions'],
  ['sessions.', 'Sign-outs'],
  ['password', 'Passwords'],
  ['sign_in.failed', 'Failed passwords'],
]
