import { useSession } from '@/domain/auth/SessionProvider'
import { log } from '@/shared/lib/log'
import { useGo } from '@/shared/hooks/useGo'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { PrivacyPanel } from './PrivacyPanel'
import { SecurityLog } from './SecurityLog'
import { SupportAccessPanel } from './SupportAccessPanel'

export default function SecuritySection() {
  const { account, can } = useSession()
  const go = useGo()
  const held = account?.capabilities ?? []
  const companyLog = held.includes('audit.view') || can('people')
  const privacy = held.includes('privacy.request') || held.includes('privacy.requests.manage')
  const support = held.includes('auth.support_access.manage')
  if (!companyLog && !privacy && !support) return <RequireCap cap="people">{null}</RequireCap>
  if (!account)
    return (
      <>
        <PageHead title="Settings" />
        <Card>
          <Empty
            icon="⊘"
            title="Security and company log is not open on this session"
            action={
              <Btn size="sm" variant="outline" onClick={() => go({ to: '/settings' })}>
                Back to Settings
              </Btn>
            }
          >
            This session did not come through the sign-in service, so the company log, privacy and support access are not available.
          </Empty>
        </Card>
      </>
    )
  return (
    <>
      {companyLog ? (
        <SettingsSection title="Company log" sub="Every sign-in and every sensitive action. Times in IST.">
          <SecurityLog onError={(e) => log.warn('Security log', e)} />
        </SettingsSection>
      ) : null}
      {privacy ? (
        <SettingsSection title="Privacy">
          <PrivacyPanel />
        </SettingsSection>
      ) : null}
      {support ? (
        <SettingsSection title="Support access">
          <SupportAccessPanel />
        </SettingsSection>
      ) : null}
    </>
  )
}
