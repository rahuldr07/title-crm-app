import { useSyncExternalStore } from 'react'

const photos = new Map<string, string>()
const listeners = new Set<() => void>()
let version = 0

export const receiptKey = (boxId: string, voucher: number) => `${boxId}:${voucher}`

export function keepReceipt(key: string, uri: string) {
  photos.set(key, uri)
  version += 1
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useReceipts() {
  useSyncExternalStore(subscribe, () => version)
  return photos
}
