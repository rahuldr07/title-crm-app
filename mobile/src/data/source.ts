import type { AuthenticatorSetup, SecondFactors, StepUpKind,
  AttendanceDecision,
  ChatMessage,
  ChatPage,
  ChatPerson,
  ChatUnread,
  Conversation,
  Mute,
  OrderThread,
  Presence,
  Reaction,
  Seen,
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
  EntryInput,
  LedgerRow,
  Opening,
  PayrollCost,
  PayrollRun,
  PettyBox,
  SearchResult,
  Report,
  ReportKind,
  AssignInput,
  Draft,
  DraftChange,
  DraftDetail,
  DocFile,
  CostInput,
  DraftStatus,
  Exceptions,
  IntakeAddress,
  IntakeNames,
  Replaced,
  Desk,
  LoadRow,
  Waiting,
  GiveOut,
  Given,
} from './types'

export interface Source {
  demo: boolean
  signIn(email: string, password: string): Promise<SignInStep>
  verify(method: string, code: string): Promise<void>
  resendCode(): Promise<void>
  forgotPassword(email: string): Promise<void>
  secondFactors(): Promise<SecondFactors>
  startAuthenticator(): Promise<AuthenticatorSetup>
  confirmAuthenticator(code: string): Promise<SecondFactors>
  removeAuthenticator(): Promise<SecondFactors>
  newRecoveryCodes(): Promise<string[]>
  stepUp(kind: StepUpKind, value: string): Promise<void>
  me(): Promise<Me | null>
  signOut(): Promise<void>
  orders(q: OrdersQuery): Promise<OrderList>
  order(id: string): Promise<OrderDetail>
  start(order: Order, stage: Stage): Promise<void>
  pause(order: Order, stage: Stage): Promise<void>
  move(order: Order, input: MoveInput): Promise<void>
  addNote(order: Order, body: string): Promise<void>
  removeNote(order: Order, noteId: string): Promise<void>
  addCost(order: Order, cost: CostInput): Promise<void>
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
  exceptions(): Promise<Exceptions>
  desk(departmentId?: string): Promise<Desk>
  loadToday(): Promise<LoadRow[]>
  waiting(): Promise<Waiting>
  giveOutPreview(ids: string[]): Promise<GiveOut>
  giveOut(ids: string[]): Promise<GiveOut>
  given(day?: string): Promise<Given>
  assign(orderId: string, stage: Stage, input: AssignInput): Promise<void>
  replaceToday(): Promise<Replaced>
  intakeAddress(): Promise<IntakeAddress>
  intakeNames(): Promise<IntakeNames>
  drafts(status: DraftStatus | 'waiting'): Promise<Draft[]>
  draftCount(): Promise<number>
  draft(id: string): Promise<DraftDetail>
  orderFiles(orderId: string): Promise<DocFile[]>
  fileData(fileId: string): Promise<string>
  changeDraft(id: string, change: DraftChange): Promise<void>
  createFromDraft(id: string, confirmDuplicate: boolean): Promise<{ id: string; number: string }>
  applyDraft(id: string, expectedStatus: string, lockVersion: number): Promise<void>
  dismissDraft(id: string, reason: string): Promise<void>
  reopenDraft(id: string): Promise<void>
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
  recordPetty(boxId: string, input: EntryInput): Promise<LedgerRow>
  search(q: string): Promise<SearchResult>
  report(kind: ReportKind, range: Range): Promise<Report>
  readNotification(id?: string): Promise<void>
  conversations(): Promise<Conversation[]>
  conversation(id: string): Promise<Conversation>
  messages(id: string, beforeSeq?: number): Promise<ChatPage>
  send(id: string, body: string, clientId: string, replyToSeq?: number | null): Promise<ChatMessage>
  editMessage(messageId: string, body: string): Promise<ChatMessage>
  removeMessage(messageId: string): Promise<ChatMessage>
  react(messageId: string, emoji: Reaction, on: boolean): Promise<ChatMessage>
  saveToNote(messageId: string, orderId: string): Promise<void>
  readTo(id: string, seq: number): Promise<void>
  seen(id: string, seq: number): Promise<Seen>
  members(id: string): Promise<ChatPerson[]>
  chatPeople(): Promise<ChatPerson[]>
  presence(ids: string[]): Promise<Presence[]>
  chatUnread(): Promise<ChatUnread>
  openDirect(accountId: string): Promise<Conversation>
  newGroup(title: string, memberIds: string[]): Promise<Conversation>
  mute(id: string, duration: Mute): Promise<void>
  pin(id: string, on: boolean): Promise<void>
  hide(id: string, on: boolean): Promise<void>
  leave(id: string): Promise<void>
  orderThread(orderId: string): Promise<OrderThread>
  openOrderThread(orderId: string): Promise<Conversation>
}

export const needsStepUp = (e: unknown) => e instanceof Error && (e as Error & { code?: string }).code === 'auth.step_up_required'
