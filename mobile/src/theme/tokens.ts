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
  sectionGap: 32,
  cardPad: 16,
  cardGap: 12,
  touch: 44,
  rowHeight: 56,
  rowHeightCompact: 44,
  tabBarHeight: 56,
  headerHeight: 44,
  hairline: 1,
  maxContentWidth: 560,
} as const

export const radius = {
  xs: 12,
  control: 12,
  chip: 12,
  card: 12,
  sheet: 12,
  dot: 9999,
} as const

const font = 'System'
const mono = font

export const type = {
  largeTitle: { fontFamily: font, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontFamily: font, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  headline: { fontFamily: font, fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: 0 },
  body: { fontFamily: font, fontSize: 17, lineHeight: 24, fontWeight: '400', letterSpacing: 0 },
  callout: { fontFamily: font, fontSize: 16, lineHeight: 22, fontWeight: '400', letterSpacing: 0 },
  subhead: { fontFamily: font, fontSize: 15, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  footnote: { fontFamily: font, fontSize: 13, lineHeight: 18, fontWeight: '400', letterSpacing: 0 },
  caption: { fontFamily: font, fontSize: 12, lineHeight: 16, fontWeight: '500', letterSpacing: 0.2 },
  figure: { fontFamily: font, fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.6 },
  figureSmall: { fontFamily: font, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.3 },
  button: { fontFamily: font, fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: 0 },
  code: { fontFamily: mono, fontSize: 13, lineHeight: 18, fontWeight: '500', letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
} as const

export const weight = { regular: '400', medium: '500', semibold: '600', bold: '700' } as const

export const shadow = {
  none: { shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
  card: { shadowColor: '#24344B', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 2, elevation: 0 },
  float: { shadowColor: '#24344B', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.13, shadowRadius: 24, elevation: 6 },
  sheet: { shadowColor: '#14233B', shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.18, shadowRadius: 30, elevation: 16 },
} as const

export const shadowDark = {
  none: shadow.none,
  card: { shadowColor: '#000000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.3, shadowRadius: 3, elevation: 0 },
  float: { shadowColor: '#000000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 24, elevation: 0 },
  sheet: { shadowColor: '#000000', shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.6, shadowRadius: 30, elevation: 0 },
} as const

export const motion = {
  fast: 120,
  base: 200,
  sheet: 320,
  spring: { damping: 22, stiffness: 240, mass: 1 },
} as const

export const opacity = { disabled: 0.4, pressed: 0.85 } as const

