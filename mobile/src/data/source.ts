import type {
  Balances,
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
}
