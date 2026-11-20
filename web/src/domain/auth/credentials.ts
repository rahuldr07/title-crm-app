import { currentStaff } from '@/domain/people/roster'
import type { Person } from '@/data/types'

export type CredentialCheck = { ok: true; person: Person } | { ok: false; error: string }

const normalise = (email: string) => email.trim().toLowerCase()

const personByEmail = (email: string): Person | undefined =>
  currentStaff().find((s) => (s.e ?? '').toLowerCase() === normalise(email))

export interface CredentialOptions {
  passwordChecked: boolean
}

export function checkCredentials(
  email: string,
  password: string,
  { passwordChecked }: CredentialOptions,
): CredentialCheck {
  if (passwordChecked) {
    return {
      ok: false,
      error: 'This build signs in against the database. The sign-in service is not reachable.',
    }
  }
  if (!normalise(email)) return { ok: false, error: 'Your email address.' }
  if (!password) {
    return { ok: false, error: 'A password. It is not checked yet, but it is not optional either.' }
  }

  const known = personByEmail(email)
  if (known) {
    if (known.active === false) {
      return { ok: false, error: `${known.n}’s account is disabled. A company admin can re-enable it.` }
    }
    return { ok: true, person: known }
  }

  return { ok: false, error: 'That address is not on the roster. Check it, or ask your admin to add you.' }
}
