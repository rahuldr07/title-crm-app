import { STAGES } from '@/data/org'
import type { Order } from '@/data/types'

export interface Draft {
  addr: string
  county: string
  st: string
  parcel: string
  client: string
  product: string
  ref: string
  eff: string
  buyer: string
  seller: string
  instr: string
  tier: string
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
    ...(f.tier === 'rush' || f.tier === 'priority' ? { tier: f.tier } : {}),
  }
}
