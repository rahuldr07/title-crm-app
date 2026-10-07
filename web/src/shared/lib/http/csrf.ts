let pending: Promise<string> | null = null

export function csrfToken(load: () => Promise<string>): Promise<string> {
  pending ??= load().catch((error: unknown) => {
    pending = null
    throw error
  })
  return pending
}

export function clearCsrf(): void {
  pending = null
}
