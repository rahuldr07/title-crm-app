import { denied } from '@/domain/auth/capWords'

export interface Viewer {
  viewerId: string
  personId: string
  can: (capability: string) => boolean
  sameDepartment: boolean
  server: boolean
}

export function statsRefusal(v: Viewer): string | null {
  if (v.viewerId === v.personId) return null
  if (v.can('attendance.view') || v.can('people')) return null
  if (v.can('all') && v.sameDepartment) return null
  const why = v.can('all')
    ? 'this person is not in a department you work in'
    : v.server
      ? 'the server has not given it to your account'
      : 'your role does not have it'
  return denied('Reading another person’s month', v.server ? 'attendance.view' : 'people', why)
}
