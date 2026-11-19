import { STAGES } from '@/data/org'
import type { MailItem, Order } from '@/data/types'
import { currentClients } from '@/domain/company/clients'
import { now } from '@/shared/lib/clock'
import { fmtDate } from '@/shared/lib/format'
import { MAILBOX } from '@/data/intake'
import { draftFromMail, type Draft } from './fromMail'

const blankOrder = (): Draft => ({
  addr: '',
  county: '',
  st: '',
  parcel: '',
  client: currentClients().filter((c) => c.active !== false)[0]?.n ?? '',
  product: 'PRLP',
  ref: '',
  eff: fmtDate(now()),
  buyer: '',
  seller: '',
  instr: '',
  tier: 'standard',
})

export const mailRead = (mail: string | undefined): MailItem | undefined =>
  mail ? MAILBOX(now()).find((m) => m.x.some(([k, v]) => k === 'Order no' && v === mail)) : undefined

export function startingDraft(mail: string | undefined, product?: string): Draft {
  const read = mailRead(mail)
  return { ...blankOrder(), ...(product ? { product } : {}), ...(read ? draftFromMail(read) : {}) }
}

export function splitAddress(addr: string): { street: string; city: string } | null {
  const at = addr.indexOf(',')
  if (at < 0) return null
  const street = addr.slice(0, at).trim()
  const city = addr.slice(at + 1).trim()
  return street && city ? { street, city } : null
}

export const feeFor = (productFee: number, tierUp: number): number =>
  Math.round((productFee + tierUp) * 100) / 100

export function duplicateOf<T extends Pick<Order, 'cl' | 'prop'>>(
  d: Pick<Draft, 'addr' | 'client'>,
  orders: () => readonly T[],
): T | undefined {
  return d.addr.trim()
    ? orders().find((o) => o.cl === d.client && o.prop.toLowerCase().trim() === d.addr.toLowerCase().trim())
    : undefined
}

export function orderFromDraft(
  f: Draft,
  at: { id: string; due: Date; fee: number; recv: Date },
): Order {
  return {
    id: at.id,
    cl: f.client,
    pr: f.product,
    stt: 'search',
    st: f.st,
    co: f.county.trim(),
    prop: f.addr.trim(),
    a: Object.fromEntries(STAGES.map((s) => [s, null])),
    due: at.due,
    recv: at.recv,
    fee: at.fee,
    age: 'just arrived',
    ref: f.ref,
    buyer: f.buyer,
    seller: f.seller,
    instr: f.instr,
    parcel: f.parcel,
    eff: f.eff,
  }
}
