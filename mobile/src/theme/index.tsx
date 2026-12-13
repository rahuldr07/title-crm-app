import * as SecureStore from 'expo-secure-store'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, useColorScheme } from 'react-native'
import { PALETTES, type ThemeName } from './palettes'
import { shadow, shadowDark, shadowLite, shadowLiteDark, type Palette, type StageTone } from './tokens'

export * from './tokens'
export { PALETTES, type ThemeName } from './palettes'

export type ThemeChoice = 'system' | ThemeName

export type Theme = { c: Palette; shadow: typeof shadow | typeof shadowDark | typeof shadowLite | typeof shadowLiteDark; dark: boolean; name: ThemeName; choice: ThemeChoice; choose: (t: ThemeChoice) => void }

const KEY = 'theme'
const CHOICES: readonly ThemeChoice[] = ['duet', 'ink', 'clay', 'forest', 'system']

const read = async (): Promise<string | null> => {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null
  return SecureStore.getItemAsync(KEY)
}

const write = async (v: string) => {
  if (Platform.OS === 'web') return globalThis.localStorage?.setItem(KEY, v)
  await SecureStore.setItemAsync(KEY, v)
}

const build = (name: ThemeName, choice: ThemeChoice, choose: (t: ThemeChoice) => void): Theme => {
  const p = PALETTES[name]
  return { c: p.c, dark: p.dark, shadow: Platform.OS === 'android' ? (p.dark ? shadowLiteDark : shadowLite) : p.dark ? shadowDark : shadow, name, choice, choose }
}

const Ctx = createContext<Theme | null>(null)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme()
  const [choice, setChoice] = useState<ThemeChoice>('duet')
  useEffect(() => {
    void read()
      .then((v) => {
        if (v === 'night') setChoice('duet')
        else if (v && (CHOICES as readonly string[]).includes(v)) setChoice(v as ThemeChoice)
      })
      .catch(() => undefined)
  }, [])
  const theme = useMemo(() => {
    const choose = (t: ThemeChoice) => {
      setChoice(t)
      void write(t).catch(() => undefined)
    }
    const name: ThemeName = choice === 'system' ? (scheme === 'dark' ? 'duet' : 'ink') : choice
    return build(name, choice, choose)
  }, [choice, scheme])
  return <Ctx.Provider value={theme}>{children}</Ctx.Provider>
}

export function useTheme(): Theme {
  const t = useContext(Ctx)
  return t ?? build('duet', 'duet', () => undefined)
}

const STAGE_TONE: Record<string, StageTone> = {
  search: 'search',
  search_qc: 'searchQc',
  typing: 'typing',
  typing_qc: 'typingQc',
  rts: 'rts',
  sent: 'sent',
  cancelled: 'cancelled',
  canceled: 'cancelled',
}

export const toneOfStatus = (status: string): StageTone => STAGE_TONE[status] ?? 'hold'

const STAGE_LABEL: Record<string, string> = {
  search: 'Search',
  search_qc: 'Search QC',
  typing: 'Typing',
  typing_qc: 'Typing QC',
  rts: 'Ready to send',
  sent: 'Sent',
  new: 'New',
  cancelled: 'Cancelled',
  canceled: 'Cancelled',
  on_hold: 'Hold',
  hold: 'Hold',
  doc_req: 'Doc Req',
  fee_approval: 'Fee Approval',
  eff_date: 'Eff Date',
  clarification: 'Clarification',
}

export type WaitsOn = 'client' | 'county' | 'lead'

export const WAITS: Record<string, { label: string; hint: string; on: WaitsOn }> = {
  doc_req: { label: 'Doc Req', hint: 'Documents asked for from the client', on: 'client' },
  clarification: { label: 'Clarification', hint: 'A question for the client', on: 'client' },
  fee_approval: { label: 'Fee Approval', hint: 'The client has to agree to a fee', on: 'client' },
  eff_date: { label: 'Eff Date', hint: 'The county has not posted records up to the date yet', on: 'county' },
  hold: { label: 'Hold', hint: 'Stopped for any other reason', on: 'lead' },
  on_hold: { label: 'Hold', hint: 'Stopped for any other reason', on: 'lead' },
}

export const isWaitCode = (status: string) => status in WAITS

const STAGE_SHORT: Record<string, string> = {
  search: 'S',
  search_qc: 'SQC',
  typing: 'T',
  typing_qc: 'TQC',
  rts: 'RTS',
  sent: 'Sent',
}

export const statusLabel = (status: string): string =>
  STAGE_LABEL[status] ?? status.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase())

export const statusShort = (status: string): string => STAGE_SHORT[status] ?? 'Hold'

export const STAGES = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const
