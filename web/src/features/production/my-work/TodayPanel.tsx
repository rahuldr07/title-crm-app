import type { ReactNode } from 'react'
import { TabPanel } from '@/shared/ui/Tabs'

export function TodayPanel({ tabs, children }: { tabs: ReactNode; children: ReactNode }) {
  return tabs ? (
    <TabPanel id="mywork" index={0}>
      {children}
    </TabPanel>
  ) : (
    children
  )
}
