import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Dashboard = z.object({
  throughput: z.object({
    received_today: z.number(),
    received_week: z.number(),
    delivered_today: z.number(),
    delivered_week: z.number(),
  }),
  on_time: z.object({
    delivered: z.number(),
    late: z.number(),
    rate_bps: z.nullable(z.number()),
    target_bps: z.number(),
    meets_target: z.nullable(z.boolean()),
  }),
  open_orders: z.number(),
  open_by_status: z.array(z.object({ status: z.string(), count: z.number() })),
  past_due: z.number(),
  due_within_4h: z.number(),
  at_risk: z.number(),
  unassigned: z.nullable(z.number()),
  to_give_out: z._default(z.nullable(z.number()), null),
  department_load: z.array(
    z.object({ department_id: z.string(), code: z.string(), name: z.string(), open_orders: z.number(), late_orders: z._default(z.number(), 0), people: z.number() }),
  ),
  top_clients: z.array(
    z.object({ client_id: z.string(), code: z.string(), name: z.string(), orders: z.number(), revenue: z.nullable(z.string()) }),
  ),
  money: z.nullable(
    z.object({
      open_value: z.string(),
      delivered_week_value: z.string(),
      billing: z.optional(
        z.nullable(
          z.object({
            unbilled_orders: z.number(),
            unbilled_amount: z.string(),
            clients_to_bill: z.number(),
            owed: z.string(),
            overdue: z.string(),
            overdue_invoices: z.number(),
          }),
        ),
      ),
    }),
  ),
  waiting: z.optional(z.nullable(z.object({ count: z.number(), oldest_started_at: z.nullable(z.string()) }))),
})

const Alert = z.object({
  kind: z.enum(['broken_links', 'link_check_due', 'past_due', 'follow_up', 'thin_departments']),
  severity: z.enum(['bad', 'warn']),
  count: z.number(),
  names: z.array(z.string()),
  target: z.string(),
  last_checked_at: z.optional(z.nullable(z.string())),
})

const Badges = z.object({
  past_due: z.nullable(z.number()),
  follow_ups: z.nullable(z.number()),
  broken_links: z.nullable(z.number()),
  unbilled: z.nullable(z.number()),
})

export type WireDashboard = z.infer<typeof Dashboard>
export type WireAlert = z.infer<typeof Alert>
export type WireBadges = z.infer<typeof Badges>

export const fetchDashboard = () => http.get('/dashboard', { schema: Dashboard, poll: true })
export const fetchAlerts = () => http.get('/alerts', { schema: z.array(Alert), poll: true })
export const fetchBadges = () => http.get('/badges', { schema: Badges, poll: true })

const Kind = z.enum(['received_delivered', 'turnaround', 'productivity', 'quality', 'revenue', 'aging', 'sla_breaches'])
const Cell = z.nullable(z.union([z.string(), z.number()]))

const ReportOut = z.object({
  kind: Kind,
  group: z.string(),
  since: z.string(),
  until: z.string(),
  generated_at: z.string(),
  columns: z.array(z.object({ key: z.string(), label: z.string(), kind: z.enum(['text', 'count', 'hours', 'score', 'bps', 'money']) })),
  rows: z.array(z.array(Cell)),
  totals: z.nullable(z.array(Cell)),
})

const ExportOut = z.object({
  id: z.string(),
  kind: Kind,
  status: z.enum(['queued', 'done', 'failed']),
  format: z.enum(['csv', 'xlsx']),
  note: z.nullable(z.string()),
  error: z.nullable(z.string()),
  filename: z.nullable(z.string()),
})

export const downloadedMessage = (name: string, note: string | null) =>
  note ? `${name} downloaded. ${note}` : `${name} downloaded`

export type ReportKind = z.infer<typeof Kind>
export type WireReport = z.infer<typeof ReportOut>
export type ExportFormat = 'csv' | 'xlsx'

export interface ReportWindow {
  since?: string
  until?: string
  client_id?: string
}

const query = (w: ReportWindow): string => {
  const q = new URLSearchParams(Object.entries(w).filter((e): e is [string, string] => !!e[1]))
  return q.size ? `?${q.toString()}` : ''
}

export const fetchReport = (kind: ReportKind, w: ReportWindow = {}) =>
  http.get(`/reports/${kind}${query(w)}`, { schema: ReportOut })
export const addExport = (kind: ReportKind, format: ExportFormat, w: ReportWindow = {}) =>
  http.post('/reports/exports/add', { kind, format, ...w }, { schema: ExportOut })
export const fetchExport = (id: string) => http.get(`/reports/exports/${id}`, { schema: ExportOut })

export async function downloadExportFile(id: string, name: string): Promise<void> {
  const file = await http.post<Blob>(`/reports/exports/${id}/download`, undefined, { blob: true })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
