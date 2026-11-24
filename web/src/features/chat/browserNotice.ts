const KEY = 'titlecrm.chat.notices'

let broken = false

export const noticesSupported = (): boolean => !broken && typeof Notification !== 'undefined'

export const noticesBlocked = (): boolean => noticesSupported() && Notification.permission === 'denied'

const keyOf = (me: string) => `${KEY}.${me}`

export function noticesOn(me: string): boolean {
  if (!noticesSupported() || Notification.permission !== 'granted') return false
  try {
    return localStorage.getItem(keyOf(me)) === 'on'
  } catch {
    return false
  }
}

export async function setNotices(me: string, on: boolean): Promise<boolean> {
  const granted = on && noticesSupported() && (await Notification.requestPermission()) === 'granted'
  try {
    if (granted) localStorage.setItem(keyOf(me), 'on')
    else localStorage.removeItem(keyOf(me))
  } catch {
    return false
  }
  return granted
}

export function notify(tag: string, title: string, body: string, open: () => void): void {
  try {
    const n = new Notification(title, { tag, body })
    n.onclick = () => {
      window.focus()
      open()
      n.close()
    }
  } catch {
    broken = true
  }
}
