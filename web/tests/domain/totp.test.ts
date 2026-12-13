import { describe, expect, it } from 'vitest'
import { base32Bytes, codeMatches, keyGroups, qrSvg, recoveryFile, secondsLeft, stepAt, svgDataUrl, totpCode } from '@/domain/auth/totp'
import { wallNow } from '@/shared/lib/clock'
import { demoBackend, DEMO_SECRET, MISMATCH } from '@/features/auth/security/twoStep/demo'

const RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

describe('totp', () => {
  it('reads base32 into bytes', () => {
    expect(new TextDecoder().decode(base32Bytes(RFC))).toBe('12345678901234567890')
    expect(new TextDecoder().decode(base32Bytes('gezd gnbv-gy3t qojq'))).toBe('1234567890')
    expect(() => base32Bytes('ABC1')).toThrow()
  })

  it('makes the RFC 6238 codes', async () => {
    expect(await totpCode(RFC, stepAt(59_000))).toBe('287082')
    expect(await totpCode(RFC, stepAt(1_111_111_109_000))).toBe('081804')
    expect(await totpCode(RFC, stepAt(20_000_000_000_000))).toBe('353130')
  })

  it('accepts the code one step either side and nothing further', async () => {
    const at = 1_111_111_109_000
    const before = await totpCode(RFC, stepAt(at) - 1)
    const far = await totpCode(RFC, stepAt(at) - 2)
    expect(await codeMatches(RFC, before, at)).toBe(true)
    expect(await codeMatches(RFC, far, at)).toBe(false)
  })

  it('counts down within a thirty-second step', () => {
    expect(secondsLeft(0)).toBe(30)
    expect(secondsLeft(29_000)).toBe(1)
    expect(secondsLeft(30_000)).toBe(30)
  })

  it('groups the key in fours for typing', () => {
    expect(keyGroups('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP')
    expect(keyGroups('JBSWY3====')).toBe('JBSW Y3')
  })

  it('draws a square QR with a quiet border', () => {
    const svg = qrSvg(4, '9' + '0' + 'f' + '6')
    expect(svg).toContain('viewBox="-4 -4 12 12"')
    expect(svg).toContain('M0 0h1v1h-1zM3 0h1v1h-1z')
    expect(svg).toContain('M0 2h4v1h-4z')
    expect(svgDataUrl(svg).startsWith('data:image/svg+xml;charset=utf-8,%3Csvg')).toBe(true)
  })

  it('writes a recovery file with numbered codes', () => {
    const text = recoveryFile(['AAAA-BBBB', 'CCCC-DDDD'], 'harry@example.com', '2026-12-13')
    expect(text).toContain('For harry@example.com, made 2026-12-13.')
    expect(text).toContain(' 1. AAAA-BBBB\n 2. CCCC-DDDD')
  })
})

describe('demo two-step backend', () => {
  it('turns on only with a real code, then makes ten codes and turns off', async () => {
    const demo = demoBackend()
    expect(await demo.factors()).toEqual({ authenticator: false, passkeys: [], recovery_codes_left: 0 })
    const setup = await demo.start()
    expect(setup.uri).toContain(`secret=${DEMO_SECRET}`)
    expect(setup.qr_svg).toContain('<path d="M')
    await expect(demo.confirm('000000')).rejects.toThrow(MISMATCH)
    const code = await totpCode(DEMO_SECRET, stepAt(wallNow().getTime()))
    expect((await demo.confirm(code)).authenticator).toBe(true)
    const codes = await demo.codes()
    expect(codes).toHaveLength(10)
    expect(codes.every((c) => /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/.test(c))).toBe(true)
    expect((await demo.factors()).recovery_codes_left).toBe(10)
    expect(await demo.remove()).toEqual({ authenticator: false, passkeys: [], recovery_codes_left: 0 })
  })
})
