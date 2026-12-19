export const TEAM_TABS = ['Today', 'Schedule', 'Month', 'Late arrivals'] as const

export type AttendanceTab = (typeof TEAM_TABS)[number]

export const MAIN_TAB_NAME: Partial<Record<AttendanceTab, string>> = { Schedule: 'Roster', 'Late arrivals': 'Late marks' }

const OLD: Record<string, AttendanceTab> = {
  'By month': 'Month',
  'This month': 'Month',
  Patterns: 'Month',
  'Late logins': 'Late arrivals',
  'Late marks': 'Late arrivals',
  Roster: 'Schedule',
  Approvals: 'Today',
}

export const attendanceTab = (t?: string): AttendanceTab =>
  t && (TEAM_TABS as readonly string[]).includes(t) ? (t as AttendanceTab) : ((t ? OLD[t] : undefined) ?? 'Today')

export const SETUP_TABS: readonly string[] = ['Rules and sites', 'Rules', 'Setup', 'How it works']
