export type Palette = {
  background: string
  surface: string
  surfaceRaised: string
  surfaceMuted: string
  surfacePressed: string
  band: string
  border: string
  borderStrong: string
  text: string
  textSecondary: string
  textMuted: string
  textOnPrimary: string
  primary: string
  primaryPressed: string
  primarySoft: string
  primarySoftText: string
  ring: string
  accent: string
  accentSoft: string
  danger: string
  dangerPressed: string
  dangerSoft: string
  dangerText: string
  textOnDanger: string
  success: string
  successSoft: string
  successText: string
  warning: string
  warningSoft: string
  warningText: string
  info: string
  infoSoft: string
  infoText: string
  neutralSoft: string
  neutralText: string
  noteSurface: string
  noteBorder: string
  noteText: string
  overlay: string
  tabBar: string
  tabIcon: string
  tabIconActive: string
  skeleton: string
  stage: Record<StageTone, { solid: string; soft: string; text: string }>
  meter: { track: string; done: string; safe: string; risk: string; late: string }
}

export type StageTone = 'search' | 'searchQc' | 'typing' | 'typingQc' | 'rts' | 'sent' | 'hold' | 'cancelled'

export const space = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const

export const layout = {
  gutter: 16,
  sectionGap: 28,
  cardPad: 18,
  heroPad: 22,
  cardGap: 10,
  touch: 44,
  rowHeight: 52,
  rowHeightAvatar: 60,
  rowHeightCompact: 44,
  tabBarHeight: 64,
  headerHeight: 44,
  hairline: 1,
  maxContentWidth: 560,
} as const

export const radius = {
  xs: 14,
  control: 9999,
  chip: 9999,
  card: 22,
  sheet: 28,
  pill: 9999,
  dot: 9999,
} as const

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
} as const

export const familyFor = (w: string | number | undefined) => {
  const n = typeof w === 'number' ? w : w === 'bold' ? 700 : Number(w ?? 400) || 400
  return n >= 600 ? fonts.semibold : n >= 500 ? fonts.medium : fonts.regular
}

const t = (fontSize: number, lineHeight: number, w: '400' | '500' | '600', letterSpacing: number) => ({ fontFamily: familyFor(w), fontSize, lineHeight, fontWeight: w, letterSpacing })

export const type = {
  display: { ...t(44, 48, '600', -1.2), fontVariant: ['tabular-nums'] },
  largeTitle: t(30, 36, '600', -0.8),
  title: t(22, 28, '600', -0.4),
  headline: t(17, 22, '600', -0.2),
  body: t(17, 24, '400', -0.2),
  callout: t(16, 22, '400', -0.1),
  subhead: t(15, 20, '400', -0.1),
  footnote: t(13, 18, '400', 0),
  caption: t(12, 16, '500', 0.1),
  label: t(13, 18, '600', 0),
  tab: t(10, 12, '500', 0.1),
  figure: { ...t(26, 30, '600', -0.6), fontVariant: ['tabular-nums'] },
  figureSmall: { ...t(22, 28, '600', -0.4), fontVariant: ['tabular-nums'] },
  button: t(16, 22, '600', -0.1),
  code: { ...t(13, 18, '500', 0.2), fontVariant: ['tabular-nums'] },
} as const

export const weight = { regular: '400', medium: '500', semibold: '600', bold: '600' } as const

export const shadow = {
  none: { boxShadow: 'none' },
  card: { boxShadow: '0px 1px 2px rgba(20, 20, 18, 0.06), 0px 0px 0px 0.5px rgba(20, 20, 18, 0.07)' },
  float: { boxShadow: '0px 8px 24px rgba(20, 20, 18, 0.12), 0px 0px 0px 0.5px rgba(20, 20, 18, 0.06)' },
  sheet: { boxShadow: '0px -8px 28px rgba(20, 20, 18, 0.14)' },
} as const

export const shadowDark = {
  none: shadow.none,
  card: { boxShadow: 'none' },
  float: { boxShadow: '0px 8px 24px rgba(0, 0, 0, 0.5)' },
  sheet: { boxShadow: '0px -8px 28px rgba(0, 0, 0, 0.6)' },
} as const

export const shadowLite = {
  none: shadow.none,
  card: { boxShadow: '0px 0px 0px 0.5px rgba(20, 20, 18, 0.09)' },
  float: { boxShadow: '0px 3px 8px rgba(20, 20, 18, 0.12), 0px 0px 0px 0.5px rgba(20, 20, 18, 0.06)' },
  sheet: { boxShadow: 'none' },
} as const

export const shadowLiteDark = {
  none: shadow.none,
  card: { boxShadow: 'none' },
  float: { boxShadow: '0px 3px 8px rgba(0, 0, 0, 0.45)' },
  sheet: { boxShadow: 'none' },
} as const

export const motion = {
  fast: 120,
  base: 200,
  sheet: 320,
  spring: { damping: 22, stiffness: 240, mass: 1 },
} as const

export const opacity = { disabled: 0.4, pressed: 0.85 } as const

