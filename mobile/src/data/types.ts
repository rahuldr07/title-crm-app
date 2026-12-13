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

export type MoveInput = { to: string; reason?: string | null; note?: string | null; score?: number | null; delivery?: 'email' | 'qualia' | 'titleflow' | null; waitingOn?: 'client' | 'county' | 'lead' | null }
export type SecondFactors = S['SecondFactorsOut']
export type AuthenticatorSetup = S['AuthenticatorSetupOut']
export type StepUpKind = 'password' | 'totp' | 'recovery_code'
export type CostInput = S['CostCreate']
export type OrderCost = S['titlecrm__modules__orders__schemas__CostOut']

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

export type County = S['CountyOut']
export type CountyLink = S['titlecrm__modules__counties__schemas__LinkOut']
export type LinkHealth = S['LinkHealth']
export type Client = S['ClientOut']
export type Glance = S['GlanceOut']
export type Ageing = S['AgeingOut']
export type Invoice = S['InvoiceOut']
export type InvoiceList = S['InvoiceList']
export type InvoiceStatus = S['InvoiceStatus']
export type PayrollRun = S['titlecrm__modules__payroll__schemas__RunOut']
export type Opening = S['OpeningOut']
export type Candidate = S['CandidateOut']
export type CandidateStage = S['titlecrm__modules__recruitment__rules__Stage']
export type PettyBox = S['BoxOut']
export type LedgerRow = S['LedgerRowOut']
export type EntryInput = S['EntryCreate']
export type SearchResult = S['SearchOut']
export type Report = S['ReportOut']
export type ReportKind = S['ReportKind']
export type Grouping = S['Grouping']
export type AppNotification = S['NotificationOut']
export type PayrollCost = S['titlecrm__modules__payroll__schemas__CostOut']
export type Conversation = S['ConversationOut']
export type ChatKind = S['titlecrm__modules__chat__models__Kind']
export type ChatMessage = S['ChatMessageOut']
export type ChatPage = S['ChatMessagePage']
export type ChatPerson = S['PersonOut']
export type Presence = S['PresenceOut']
export type PresenceState = S['State']
export type OrderCard = S['OrderCardOut']
export type OrderThread = S['OrderThreadOut']
export type ChatUnread = S['UnreadOut']
export type Seen = S['SeenOut']
export type Reaction = S['Reaction']
export type Mute = S['MuteUpdate']['duration']
export type Exceptions = S['ExceptionsOut']
export type ExceptionStage = S['ExceptionStage']
export type Replaced = S['ReplaceOut']
export type AssignInput = S['StageAssign']
export type CapacityRow = S['CapacityRow']
export type Desk = S['DeskOut']
export type Waiting = S['WaitingOut']
export type GiveOut = S['GiveOutOut']
export type GiveOutStage = S['GiveOutStage']
export type Given = S['GivenOut']
export type GivenRow = S['GivenRow']
export type PlacementStep = S['PlacementStep']
export type DeskPerson = S['DeskPersonOut']
export type DeskState = S['DeskState']
export type LoadRow = { id: string; name: string; dept: string; carried: number; given: number; load: number; target: number; away: string | null }
export type Draft = S['DraftOut']
export type DraftDetail = S['DraftDetail']
export type DocFile = Pick<S['FileOut'], 'id' | 'filename' | 'content_type' | 'size' | 'role' | 'page_count'>
export type DraftStatus = S['DraftStatus']
export type DraftChange = S['DraftChange']
export type Reading = S['ReadingOut']
export type IntakeAddress = S['AddressOut']
export type IntakeNames = { clients: Record<string, string>; products: Record<string, string>; counties: Record<string, string> }
