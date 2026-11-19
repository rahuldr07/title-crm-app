export type AttendanceTab = 'Today' | 'Roster' | 'By month' | 'Late logins'

const TABS: readonly string[] = ['Today', 'Roster', 'By month', 'Late logins']

export const attendanceTab = (t?: string): AttendanceTab => (t && TABS.includes(t) ? (t as AttendanceTab) : t === 'Patterns' ? 'By month' : 'Today')
