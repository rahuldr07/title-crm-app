import { allOrders, openExceptions, useOrders } from './orders'
import { isOpen, orderState } from './orderState'

const openOrders = () => allOrders().filter(isOpen)
export const pastDue = () => allOrders().filter((o) => orderState(o) === 'late')
const atRisk = () => allOrders().filter((o) => orderState(o) === 'soon')

export const usePastDueCount = (): number => useOrders().filter((o) => orderState(o) === 'late').length
export const useExceptionCount = (): number => {
  useOrders()
  return openExceptions().length
}
export const atRiskCount = () => atRisk().length
export const openCount = () => openOrders().length
