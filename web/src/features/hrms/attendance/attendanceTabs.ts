export type AttendanceTab = 'Today' | 'Roster' | 'By month' | 'Late logins' | 'Rules and sites'

const TABS: readonly string[] = ['Today', 'Roster', 'By month', 'Late logins', 'Rules and sites']

const MERGED: Record<string, AttendanceTab> = { Patterns: 'By month', Rules: 'Rules and sites', 'How it works': 'Rules and sites' }

export const attendanceTab = (t?: string): AttendanceTab =>
  t && TABS.includes(t) ? (t as AttendanceTab) : (t && MERGED[t]) || 'Today'
