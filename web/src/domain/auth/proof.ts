const BATCH = 64
const MOST_COUNTER = 0xffffffff

export interface ProofChallenge {
  parameters: Record<string, unknown>
  signature: string
}

const bytesOf = (hex: string): Uint8Array<ArrayBuffer> => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16))

const hexOf = (bytes: ArrayBuffer): string => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

const whole = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0)

function seed(nonce: Uint8Array<ArrayBuffer>, counter: number): Uint8Array<ArrayBuffer> {
  const made = new Uint8Array(nonce.length + 4)
  made.set(nonce)
  new DataView(made.buffer).setUint32(nonce.length, counter)
  return made
}

export async function solveProof({ parameters, signature }: ProofChallenge): Promise<string> {
  const nonce = bytesOf(text(parameters.nonce))
  const salt = bytesOf(text(parameters.salt))
  const prefix = text(parameters.keyPrefix).toLowerCase()
  const iterations = whole(parameters.cost)
  const bits = whole(parameters.keyLength) * 8
  if (!nonce.length || !salt.length || !prefix || !iterations || !bits) throw new Error('The proof-of-work challenge is malformed.')
  const derive = async (counter: number): Promise<string> => {
    const key = await crypto.subtle.importKey('raw', seed(nonce, counter), 'PBKDF2', false, ['deriveBits'])
    return hexOf(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, bits))
  }
  for (let start = 0; start <= MOST_COUNTER; start += BATCH) {
    const keys = await Promise.all(Array.from({ length: BATCH }, (_, i) => derive(start + i)))
    const at = keys.findIndex((k) => k.startsWith(prefix))
    const found = keys[at]
    if (found) return btoa(JSON.stringify({ challenge: { parameters, signature }, solution: { counter: start + at, derivedKey: found } }))
  }
  throw new Error('No proof-of-work answer was found.')
}
