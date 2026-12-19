const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export const PERIOD = 30

export function base32Bytes(secret: string): Uint8Array<ArrayBuffer> {
  const out: number[] = []
  let bits = 0
  let value = 0
  for (const ch of secret.replace(/[\s=-]/g, '').toUpperCase()) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error(`${ch} is not a base32 letter`)
    value = ((value << 5) | i) & 0x1fff
    bits += 5
    if (bits >= 8) {
      bits -= 8
      out.push((value >>> bits) & 255)
    }
  }
  return Uint8Array.from(out)
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / PERIOD)

export const secondsLeft = (ms: number) => PERIOD - (Math.floor(ms / 1000) % PERIOD)

export async function totpCode(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', base32Bytes(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const counter = new DataView(new ArrayBuffer(8))
  counter.setUint32(0, Math.floor(step / 2 ** 32))
  counter.setUint32(4, step >>> 0)
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter.buffer))
  const byte = (i: number) => mac[i] ?? 0
  const at = byte(19) & 15
  const n = ((byte(at) & 127) << 24) | (byte(at + 1) << 16) | (byte(at + 2) << 8) | byte(at + 3)
  return String(n % 1_000_000).padStart(6, '0')
}

export async function codeMatches(secret: string, code: string, ms: number): Promise<boolean> {
  const step = stepAt(ms)
  const near = await Promise.all([step - 1, step, step + 1].map((s) => totpCode(secret, s)))
  return near.includes(code)
}

export const keyGroups = (secret: string) => (secret.replace(/=+$/, '').match(/.{1,4}/g) ?? [secret]).join(' ')

export const svgDataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

export function qrSvg(size: number, hex: string): string {
  const width = Math.ceil(size / 4)
  let path = ''
  for (let y = 0; y < size; y++) {
    const row = hex.slice(y * width, (y + 1) * width)
    const bits = [...row].map((h) => parseInt(h, 16).toString(2).padStart(4, '0')).join('').slice(width * 4 - size)
    let x = 0
    while (x < size) {
      if (bits[x] !== '1') {
        x++
        continue
      }
      let run = 1
      while (bits[x + run] === '1') run++
      path += `M${x} ${y}h${run}v1h-${run}z`
      x += run
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${size + 8} ${size + 8}" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${size + 8}" height="${size + 8}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
}

export function recoveryFile(codes: readonly string[], who: string, made: string): string {
  return [
    'Title CRM recovery codes',
    `For ${who}, made ${made}.`,
    'Each code signs you in once if you lose your authenticator app. Keep them somewhere safe.',
    '',
    ...codes.map((c, i) => `${String(i + 1).padStart(2, ' ')}. ${c}`),
    '',
  ].join('\n')
}
