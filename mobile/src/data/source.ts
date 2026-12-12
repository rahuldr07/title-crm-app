import type {
  AttendanceDecision,
  Balances,
  Capacity,
  Correction,
  Day,
  Department,
  LeaveDecision,
  LeaveRequest,
  Overtime,
  Punch,
  PersonQuality,
  Range,
  Role,
  SecurityEvent,
  Staff,
  StaffEvent,
  TimeWorked,
  Dashboard,
  Me,
  MoveInput,
  NotificationPage,
  Order,
  OrderDetail,
  OrderList,
  OrdersQuery,
  Payslip,
  PunchInput,
  SignInStep,
  Stage,
  Today,
  Ageing,
  Candidate,
  Client,
  County,
  Glance,
  InvoiceList,
  InvoiceStatus,
  LedgerRow,
  Opening,
  PayrollCost,
  PayrollRun,
  PettyBox,
  Report,
  ReportKind,
} from './types'

export interface Source {
  demo: boolean
  signIn(email: string, password: string): Promise<SignInStep>
  verify(method: string, code: string): Promise<void>
  me(): Promise<Me | null>
  signOut(): Promise<void>
  orders(q: OrdersQuery): Promise<OrderList>
  order(id: string): Promise<OrderDetail>
  start(order: Order, stage: Stage): Promise<void>
  move(order: Order, input: MoveInput): Promise<void>
  addNote(order: Order, body: string): Promise<void>
  today(): Promise<Today>
  punch(p: PunchInput): Promise<void>
  balances(): Promise<Balances>
  payslips(): Promise<Payslip[]>
  dashboard(): Promise<Dashboard>
  notifications(): Promise<NotificationPage>
  roles(): Promise<Role[]>
  staff(): Promise<Staff[]>
  departments(): Promise<Department[]>
  staffMember(id: string): Promise<Staff>
  staffHistory(id: string): Promise<StaffEvent[]>
  days(range: Range, staffId?: string): Promise<Day[]>
  punches(range: Range, staffId?: string): Promise<Punch[]>
  signIns(accountId?: string): Promise<SecurityEvent[]>
  quality(range: Range, personId?: string): Promise<PersonQuality[]>
  timeWorked(range: Range, personId?: string): Promise<TimeWorked[]>
  capacity(): Promise<Capacity>
  leaveRequests(pending: boolean): Promise<LeaveRequest[]>
  corrections(pending: boolean): Promise<Correction[]>
  overtime(pending: boolean): Promise<Overtime[]>
  decideLeave(id: string, decision: LeaveDecision, note: string | null): Promise<void>
  decideCorrection(id: string, decision: AttendanceDecision, note: string | null): Promise<void>
  decideOvertime(id: string, decision: AttendanceDecision, note: string | null): Promise<void>
  counties(): Promise<County[]>
  clients(): Promise<Client[]>
  glance(clientId?: string): Promise<Glance>
  ageing(): Promise<Ageing>
  invoices(status?: InvoiceStatus, clientId?: string): Promise<InvoiceList>
  payrollRuns(): Promise<PayrollRun[]>
  payrollCost(runId: string): Promise<PayrollCost>
  openings(): Promise<Opening[]>
  candidates(): Promise<Candidate[]>
  advanceCandidate(id: string): Promise<void>
  rejectCandidate(id: string, reason: string): Promise<void>
  pettyBoxes(): Promise<PettyBox[]>
  pettyLedger(boxId: string): Promise<LedgerRow[]>
  report(kind: ReportKind, range: Range): Promise<Report>
  readNotification(id?: string): Promise<void>
}
