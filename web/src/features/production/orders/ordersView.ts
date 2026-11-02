export type OrdersView = {
  pill?: string
  pr?: string
  cl?: string
  dept?: string
  staff?: string
  due?: string
  stage?: string
  q?: string
  co?: string
  dw?: string
  own?: string
  peek?: string
}

let last: OrdersView = {}

export const rememberOrdersView = ({ peek: _open, ...view }: OrdersView): void => {
  last = view
}

export const lastOrdersView = (): OrdersView => last
