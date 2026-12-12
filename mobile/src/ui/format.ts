import type { Order } from '@/data/types'

const span = (mins: number) => {
  const m = Math.abs(Math.round(mins))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return m % 60 && h < 10 ? `${h}h ${m % 60}m` : `${h}h`
  return `${Math.round(h / 24)}d`
}

const time = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export const clock = (iso: string | null | undefined) => (iso ? time(new Date(iso)) : '')

export const day = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })

export const ago = (iso: string) => {
  const mins = (Date.now() - Date.parse(iso)) / 60000
  return mins < 1 ? 'just now' : `${span(mins)} ago`
}

export function due(o: Pick<Order, 'due_at' | 'standing' | 'delivered_at'>): { text: string; tone: 'danger' | 'warning' | 'muted' | 'success' } {
  if (o.standing === 'done') return { text: o.delivered_at ? `Sent ${day(o.delivered_at)}` : 'Sent', tone: 'success' }
  if (o.standing === 'paused') return { text: 'On hold', tone: 'warning' }
  const mins = (Date.parse(o.due_at) - Date.now()) / 60000
  if (mins < 0) return { text: `Late by ${span(mins)}`, tone: 'danger' }
  if (mins < 120) return { text: `Due in ${span(mins)}`, tone: 'warning' }
  if (mins < 24 * 60) return { text: `Due ${time(new Date(o.due_at))}`, tone: 'muted' }
  return { text: `Due ${day(o.due_at)}`, tone: 'muted' }
}

export const inr = (v: string | number) => `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`

export const hm = (mins: number) => `${Math.floor(mins / 60)}h ${String(Math.round(mins % 60)).padStart(2, '0')}m`

export const num = (v: string | number) => {
  const n = Number(v)
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export const usd = (v: string | number) => `${Number(v) < 0 ? '−' : ''}$${Math.abs(Number(v)).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
