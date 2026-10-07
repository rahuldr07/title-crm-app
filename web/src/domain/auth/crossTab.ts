const CHANNEL = 'titlecrm.session'
const KEY = 'titlecrm.signed-out'

type Listener = () => void

const channel = (): BroadcastChannel | null => {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
  } catch {
    return null
  }
}

export function announceSignOut(): void {
  const out = channel()
  out?.postMessage('signed-out')
  out?.close()
  try {
    localStorage.setItem(KEY, String(performance.now()))
    localStorage.removeItem(KEY)
  } catch {
    return
  }
}

export function onSignOutElsewhere(listener: Listener): () => void {
  const inbox = channel()
  const fromChannel = (event: MessageEvent) => {
    if (event.data === 'signed-out') listener()
  }
  const fromStorage = (event: StorageEvent) => {
    if (event.key === KEY && event.newValue !== null) listener()
  }
  inbox?.addEventListener('message', fromChannel)
  window.addEventListener('storage', fromStorage)
  return () => {
    inbox?.removeEventListener('message', fromChannel)
    inbox?.close()
    window.removeEventListener('storage', fromStorage)
  }
}
