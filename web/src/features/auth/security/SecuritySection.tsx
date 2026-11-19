import { useSession } from '@/domain/auth/SessionProvider'
import { log } from '@/shared/lib/log'
import { Banner } from '@/shared/ui/Banner'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { PrivacyPanel } from './PrivacyPanel'
import { SecurityLog } from './SecurityLog'
import { SupportAccessPanel } from './SupportAccessPanel'

export default function SecuritySection() {
  const { account, can } = useSession()
  const held = account?.capabilities ?? []
  const companyLog = held.includes('audit.view') || can('people')
  const privacy = held.includes('privacy.request') || held.includes('privacy.requests.manage')
  const support = held.includes('auth.support_access.manage')
  if (!companyLog && !privacy && !support) return <RequireCap cap="people">{null}</RequireCap>
  if (!account)
    return (
      <Banner tone="info" title="The company log needs the sign-in service">
        This session did not come through it, so the company log, privacy and support access are not available.
      </Banner>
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
