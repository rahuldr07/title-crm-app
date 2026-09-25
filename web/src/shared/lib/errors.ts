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

const BY_STATUS: Partial<Record<number, ErrorKind>> = { 401: 'unauthorized', 403: 'forbidden', 404: 'notFound', 409: 'conflict' }

export class AppError extends Error {
  readonly kind: ErrorKind
  readonly status: number

  constructor(kind: ErrorKind, message: string = FIX[kind], status = 0) {
    super(message)
    this.name = 'AppError'
    this.kind = kind
    this.status = status
  }
}

export const errorFor = (status: number, detail?: string | null): AppError =>
  new AppError(BY_STATUS[status] ?? (status >= 500 ? 'server' : 'validation'), detail ?? undefined, status)
