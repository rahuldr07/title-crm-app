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

export const light: Palette = {
  background: '#F7F9FC',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  surfaceMuted: '#EFF3F8',
  surfacePressed: '#E7EEF8',
  band: '#E2E9F4',
  border: '#E0E6EF',
  borderStrong: '#8392A8',
  text: '#0B1524',
  textSecondary: '#344054',
  textMuted: '#5C6B80',
  textOnPrimary: '#FFFFFF',
  primary: '#1F4E8C',
  primaryPressed: '#173C6A',
  primarySoft: '#E7EEF8',
  primarySoftText: '#1B4579',
  ring: '#2F6BC4',
  danger: '#C0271B',
  dangerPressed: '#A3221A',
  dangerSoft: '#FAEAE8',
  dangerText: '#983734',
  textOnDanger: '#FFFFFF',
  success: '#128052',
  successSoft: '#E6F3EB',
  successText: '#0F6B45',
  warning: '#B45309',
  warningSoft: '#F9EFDC',
  warningText: '#8F3F07',
  info: '#0369A1',
  infoSoft: '#E7EEF8',
  infoText: '#075985',
  neutralSoft: '#EFF3F8',
  neutralText: '#344054',
  noteSurface: '#FFF7EA',
  noteBorder: '#F0C58A',
  noteText: '#715429',
  overlay: 'rgba(10, 22, 44, 0.36)',
  tabBar: '#FFFFFF',
  tabIcon: '#5C6B80',
  tabIconActive: '#1F4E8C',
  skeleton: '#E9EEF4',
  stage: {
    search: { solid: '#3477E3', soft: '#E7EEF8', text: '#385E8D' },
    searchQc: { solid: '#7951BD', soft: '#EEE6FC', text: '#6941A6' },
    typing: { solid: '#0B8585', soft: '#D8F5F3', text: '#066C6C' },
    typingQc: { solid: '#B65286', soft: '#FEE5F0', text: '#7B2B56' },
    rts: { solid: '#A86B12', soft: '#F9EFDC', text: '#80571E' },
    sent: { solid: '#2E8B57', soft: '#E6F3EB', text: '#246548' },
    hold: { solid: '#B45309', soft: '#FDE6CF', text: '#8F3F07' },
    cancelled: { solid: '#7A88A0', soft: '#EFF3F8', text: '#5C6B80' },
  },
  meter: { track: '#E9EEF4', done: '#3273C9', safe: '#B8CDDD', risk: '#DDAD62', late: '#C97772' },
}

export const dark: Palette = {
  background: '#0A111D',
  surface: '#111A2B',
  surfaceRaised: '#152036',
  surfaceMuted: '#172235',
  surfacePressed: '#1C2A44',
  band: '#172A4A',
  border: '#22304A',
  borderStrong: '#5A6B88',
  text: '#E3E9F3',
  textSecondary: '#C1CADB',
  textMuted: '#8693A8',
  textOnPrimary: '#0A1A33',
  primary: '#86ACEB',
  primaryPressed: '#ADC7F3',
  primarySoft: '#172A4A',
  primarySoftText: '#AAC5F1',
  ring: '#8FB4EF',
  danger: '#FF7A68',
  dangerPressed: '#FF9A8B',
  dangerSoft: '#41201C',
  dangerText: '#FFB3A8',
  textOnDanger: '#2A0703',
  success: '#5CC78F',
  successSoft: '#143325',
  successText: '#7FD3A5',
  warning: '#F0A04B',
  warningSoft: '#3D2A14',
  warningText: '#F7BD78',
  info: '#5AB8F0',
  infoSoft: '#12304A',
  infoText: '#8CCDF5',
  neutralSoft: '#172235',
  neutralText: '#C1CADB',
  noteSurface: '#231D18',
  noteBorder: '#5C4526',
  noteText: '#F0D3A4',
  overlay: 'rgba(0, 0, 0, 0.62)',
  tabBar: '#0E1726',
  tabIcon: '#8693A8',
  tabIconActive: '#86ACEB',
  skeleton: '#1A2538',
  stage: {
    search: { solid: '#7AB4FE', soft: '#1B2E4B', text: '#B3D4FE' },
    searchQc: { solid: '#BF9BFE', soft: '#2E2748', text: '#D9C6FF' },
    typing: { solid: '#1ACACA', soft: '#0A3338', text: '#5BEAE9' },
    typingQc: { solid: '#F489BE', soft: '#40233A', text: '#FFB9D9' },
    rts: { solid: '#E0A631', soft: '#3D2A14', text: '#F7CE7E' },
    sent: { solid: '#5BCC80', soft: '#143325', text: '#8DE9A7' },
    hold: { solid: '#F0A04B', soft: '#3D2A14', text: '#F7BD78' },
    cancelled: { solid: '#5A6B88', soft: '#172235', text: '#8693A8' },
  },
  meter: { track: '#1A2538', done: '#6FA0E6', safe: '#3F5670', risk: '#C4923F', late: '#D4776C' },
}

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
  xs: 6,
  control: 10,
  chip: 8,
  card: 18,
  sheet: 24,
  full: 9999,
} as const

const font = 'System'
const mono = 'Menlo'

export const type = {
  largeTitle: { fontFamily: font, fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.4 },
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
  code: { fontFamily: mono, fontSize: 14, lineHeight: 20, fontWeight: '500', letterSpacing: 0 },
} as const

export const weight = { regular: '400', medium: '500', semibold: '600', bold: '700' } as const

export const shadow = {
  none: { shadowColor: 'transparent', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0, shadowRadius: 0, elevation: 0 },
  card: { shadowColor: '#24344B', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3, elevation: 1 },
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

export const themes = { light, dark } as const
