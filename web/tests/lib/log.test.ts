import { afterEach, describe, expect, it, vi } from 'vitest'
import { log, setLogContext, setLogSink, type LogEntry } from '@/shared/lib/log'

const H = '[redacted]'

function captured(): LogEntry[] {
  const entries: LogEntry[] = []
  vi.stubEnv('DEV', false)
  setLogSink((e) => entries.push(e))
  return entries
}

const detailOf = (value: unknown) => {
  const entries = captured()
  log.warn('m', value)
  return entries[0]?.detail
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  setLogContext({ route: undefined, tenant: undefined, role: undefined })
})

describe('redaction by value', () => {
  it.each([
    ['a PAN', 'PAN ABCDE1234F on file', `PAN ${H} on file`],
    ['an Aadhaar number, spaced', 'Aadhaar 1234 5678 9012.', `Aadhaar ${H}.`],
    ['an Aadhaar number, unspaced', 'id 123456789012', `id ${H}`],
    ['a bank account', 'a/c 00112233445566 credited', `a/c ${H} credited`],
    ['an IFSC', 'branch HDFC0001234', `branch ${H}`],
    ['an email', 'mail asha.k+hr@titlecrm.example.in now', `mail ${H} now`],
    ['an Indian phone', 'call +91 98765 43210', `call ${H}`],
    ['a US phone', 'call (555) 123-4567 or 555.123.4567', `call ${H} or ${H}`],
  ])('hides %s', (_, raw, safe) => {
    expect(detailOf(raw)).toBe(safe)
  })

  it('keeps dates, money, ids and short numbers', () => {
    const plain = 'Order ORD-2026-0042 due 2026-10-07 09:30 IST, $1,250.00, 14 stages, req_01J9ZK'
    expect(detailOf(plain)).toBe(plain)
  })

  it('hides a number that is an account, and keeps a count', () => {
    expect(detailOf({ n: 3, ref: 123456789012 })).toEqual({ n: 3, ref: H })
  })

  it('reads the message and an error’s stack too', () => {
    const entries = captured()
    log.error('Failed for ops@titlecrm.example', new Error('PAN ABCDE1234F refused'))
    expect(entries[0]?.message).toBe(`Failed for ${H}`)
    expect(entries[0]?.detail).toMatch(/^Error: PAN \[redacted\] refused/)
  })
})

describe('redaction by key', () => {
  it('hides every sensitive key, in any case or spelling, nested through objects and arrays', () => {
    const detail = {
      password: 'hunter2',
      token: 'abc',
      secret: 's',
      Authorization: 'Bearer x',
      'x-csrf-token': 't',
      pan: 'p',
      aadhaar: 'a',
      bankAccount: 'b',
      uan: 'u',
      esic_no: 'e',
      emails: ['x'],
      phone: 'n',
      staff: [{ name: 'Asha', ids: { panNumber: 'q', note: 'mail a@b.co' } }],
    }
    expect(detailOf(detail)).toEqual({
      password: H,
      token: H,
      secret: H,
      Authorization: H,
      'x-csrf-token': H,
      pan: H,
      aadhaar: H,
      bankAccount: H,
      uan: H,
      esic_no: H,
      emails: H,
      phone: H,
      staff: [{ name: 'Asha', ids: { panNumber: H, note: `mail ${H}` } }],
    })
  })

  it('keeps keys that only contain a sensitive word', () => {
    const detail = { company: 'Acme', expand: true, quantity: 2, status: 'sent' }
    expect(detailOf(detail)).toEqual(detail)
  })
})

describe('output', () => {
  it('drops debug and info in production and sends warn and error to the sink with the context', () => {
    const entries = captured()
    setLogContext({ route: '/orders', tenant: 't-1', role: 'lead' })
    log.debug('d')
    log.info('i')
    log.warn('w', { status: 503 }, { requestId: 'req_1' })
    log.error('e')
    expect(entries).toEqual([
      { level: 'warn', message: 'w', detail: { status: 503 }, route: '/orders', tenant: 't-1', role: 'lead', requestId: 'req_1' },
      { level: 'error', message: 'e', route: '/orders', tenant: 't-1', role: 'lead' },
    ])
  })

  it('writes every level to the console in development, never to the sink', () => {
    const sink = vi.fn()
    setLogSink(sink)
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => undefined)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    log.debug('d')
    log.warn('w', 'PAN ABCDE1234F')
    expect(debug).toHaveBeenCalledWith('[titlecrm] d')
    expect(warn).toHaveBeenCalledWith('[titlecrm] w', `PAN ${H}`)
    expect(sink).not.toHaveBeenCalled()
  })
})
