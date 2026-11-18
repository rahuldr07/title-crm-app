export const HUES = ['blue', 'violet', 'teal', 'pink', 'amber', 'green'] as const
export type HueName = (typeof HUES)[number]
export const HUE_HEX: Record<HueName, string> = { blue: '#387BCC', violet: '#8864C1', teal: '#038C8C', pink: '#B65286', amber: '#9F7106', green: '#2E9046' }

function angle(hex: string): number | null {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return null
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((x) => parseInt(x, 16)) as [number, number, number]
  const max = Math.max(r, g, b)
  const spread = max - Math.min(r, g, b)
  if (spread < 40) return null
  const sixth = max === r ? (g - b) / spread : max === g ? 2 + (b - r) / spread : 4 + (r - g) / spread
  return (sixth * 60 + 360) % 360
}

const apart = (a: number, hue: HueName) => {
  const d = Math.abs(a - angle(HUE_HEX[hue])!)
  return Math.min(d, 360 - d)
}

export function hueOf(hex: string | null | undefined): HueName | null {
  const a = hex ? angle(hex) : null
  return a === null ? null : HUES.reduce((best, hue) => (apart(a, hue) < apart(a, best) ? hue : best))
}
