export type ErrorKind = 'network' | 'timeout' | 'unauthorized' | 'forbidden' | 'validation' | 'notFound' | 'conflict' | 'server'

const FIX: Record<ErrorKind, string> = {
  network: 'The server could not be reached. Check your connection and try again.',
  timeout: 'The server did not answer in time. Try again in a moment.',
  unauthorized: 'Your session has ended. Sign in again.',
  forbidden: 'Your role does not allow this. Ask an administrator for access.',
  validation: 'Something in the request was not accepted. Check the fields and try again.',
  notFound: 'That record is no longer there. Go back and reload the list.',
  conflict: 'Someone changed this first. Reload to see their change, then try again.',
  server: 'The server hit a problem. Try again; if it keeps happening, tell your administrator.',
}

export const messageFor = (kind: ErrorKind): string => FIX[kind]

const BY_STATUS: Partial<Record<number, ErrorKind>> = { 401: 'unauthorized', 403: 'forbidden', 404: 'notFound', 409: 'conflict' }

export interface ErrorFacts {
  code?: string | undefined
  requestId?: string | undefined
  fields?: Readonly<Record<string, string>> | undefined
  confirm?: readonly string[] | undefined
  retryAfter?: number | undefined
}

export class AppError extends Error {
  readonly kind: ErrorKind
  readonly status: number
  readonly code: string | null
  readonly requestId: string | null
  readonly fields: Readonly<Record<string, string>>
  readonly confirm: readonly string[]
  readonly retryAfter: number | null

  constructor(kind: ErrorKind, message: string = messageFor(kind), status = 0, facts: ErrorFacts = {}) {
    super(message)
    this.name = 'AppError'
    this.kind = kind
    this.status = status
    this.code = facts.code ?? null
    this.requestId = facts.requestId ?? null
    this.fields = facts.fields ?? {}
    this.confirm = facts.confirm ?? []
    this.retryAfter = facts.retryAfter ?? null
  }

  get idle(): boolean {
    return this.code === 'auth.session_idle'
  }

  get stepUp(): boolean {
    return this.code === 'auth.step_up_required'
  }
}

export const errorFor = (status: number, detail?: string | null, facts?: ErrorFacts): AppError =>
  new AppError(BY_STATUS[status] ?? (status >= 500 ? 'server' : 'validation'), detail ?? undefined, status, facts)

export const refusalOf = (e: unknown): string | null => (e instanceof AppError && e.kind === 'forbidden' ? e.message : null)

export const serviceDown = (error: unknown, demo: boolean): boolean =>
  error instanceof AppError && (error.status === 0 || (demo && error.status === 503))
