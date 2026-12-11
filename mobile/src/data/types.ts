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

export type Staff = S['StaffOut']
export type Department = S['DepartmentOut']
export type Day = S['DayOut']
export type Punch = S['PunchOut']
export type SecurityEvent = S['SecurityEventOut']
export type PersonQuality = S['PersonQuality']
export type TimeWorked = S['TimeWorked']
export type Capacity = S['CapacityOut']
export type StaffEvent = S['titlecrm__modules__staff__schemas__EventOut']
export type LeaveRequest = S['titlecrm__modules__leave__schemas__RequestOut']
export type Correction = S['CorrectionOut']
export type Overtime = S['OvertimeOut']
export type LeaveDecision = S['titlecrm__modules__leave__rules__Decision']
export type AttendanceDecision = S['titlecrm__modules__attendance__models__Decision']

export type Role = Pick<S['RoleOut'], 'id' | 'name' | 'members'>

export type Range = { first: string; last: string }

export type Approval =
  | { kind: 'leave'; item: LeaveRequest }
  | { kind: 'correction'; item: Correction }
  | { kind: 'overtime'; item: Overtime }
