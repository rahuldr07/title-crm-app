export interface Named {
  n: string
  srv?: { accountId: string | null } | undefined
}

export interface Viewer {
  accountId: string | undefined
  name: string | undefined
}

export function accountName(id: string | null | undefined, staff: readonly Named[], me: Viewer, fallback = 'A teammate'): string {
  if (!id) return fallback
  if (me.accountId && id === me.accountId) return me.name ?? fallback
  return staff.find((s) => s.srv?.accountId === id)?.n ?? fallback
}
