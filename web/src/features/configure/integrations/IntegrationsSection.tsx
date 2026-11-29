import { Icon, type IconName } from '@/shared/ui/Icon'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { CONNECTORS } from '@/data/integrations'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { Inline } from '@/shared/ui/Layout'

const VERB: Record<string, string> = {
  Connect: 'Connecting',
  Configure: 'Configuring',
  'Set up': 'Setting up',
}

const GLYPH: Record<string, IconName> = { mail: 'mail', titleflow: 'layers', quickbooks: 'dollar', zapier: 'zap', slack: 'chat', county: 'map' }

function ConnectorIcon({ k }: { k: string }) {
  return (
    <span className="grid size-8 flex-none place-items-center rounded-xs bg-accent-soft text-primary">
      <Icon name={GLYPH[k] ?? 'plug'} className="size-4" />
    </span>
  )
}

function Integrations() {
  const notBuilt = useNotBuilt()

  const exportConnectors = () =>
    downloadCSV(csvName('integrations'), [
      ['Connector', 'What it does', 'Status', 'What connecting it needs'],
      ...CONNECTORS.map((c) => [c.n, c.d, c.connected ? 'Connected' : 'Not connected', c.needs]),
    ])

  return (
    <SettingsSection title={`${CONNECTORS.length} services`} sub="Titleflow is optional: Title CRM works without it.">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {CONNECTORS.map((c) => (
          <Card padded key={c.k} className="flex flex-col">
            <Inline gap={10} align={false} className="mb-2 items-start">
              <ConnectorIcon k={c.k} />
              <div className="grid justify-items-start gap-1">
                <b className="text-base">{c.n}</b>
                {c.connected ? <Chip kind="v">Connected</Chip> : null}
              </div>
            </Inline>
            <p className="flex-1 text-13 leading-[1.55]">
              {c.d}
            </p>
            <Btn
              size="sm"
              variant="outline"
              className="mt-2.5 self-start"
              onClick={() => notBuilt(`${VERB[c.cta] ?? 'Connecting'} ${c.n}`, c.needs, exportConnectors)}
            >
              {c.cta}
            </Btn>
          </Card>
        ))}
      </div>
    </SettingsSection>
  )
}

export default function IntegrationsSection() {
  return (
    <RequireCap cap="config">
      <Integrations />
    </RequireCap>
  )
}
