import type { components } from '@/api/schema'

type S = components['schemas']

export type Me = S['MeOut']
export type Order = S['OrderOut']
export type OrderDetail = S['OrderDetail']
export type OrderList = S['OrderList']
export type OrderView = S['OrderView']
export type Stage = S['titlecrm__modules__orders__rules__Stage']
export type StageRow = S['StageOut']
export type Target = S['TargetOut']
export type Note = S['NoteOut']
export type Activity = S['titlecrm__modules__orders__schemas__ActivityOut']
export type Today = S['TodayOut']
export type Direction = S['Direction']
export type WorkLocation = S['WorkLocation']
export type Balances = S['BalancesOut']
export type Payslip = S['MyPayslipOut']
export type Dashboard = S['DashboardOut']
export type NotificationPage = S['NotificationPage']
export type Badges = S['BadgesOut']

export type SignInStep = { kind: 'code'; methods: string[] } | { kind: 'signed_in' }

export type MoveInput = { to: string; reason?: string | null; note?: string | null; score?: number | null }

export type PunchInput = { direction: Direction; location: WorkLocation; latitude?: number; longitude?: number; accuracy?: number }

export type OrdersQuery = { view: OrderView; q?: string; stage?: string[] }
