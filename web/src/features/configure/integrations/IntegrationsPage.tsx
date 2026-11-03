import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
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

function ConnectorIcon({ children }: { children: string }) {
  return (
    <span
      className="w-8 h-8 rounded-md bg-tone-brand-soft text-primary grid place-items-center text-base flex-none"
    >
      {children}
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
    <>
      <PageHead title="Integrations" sub="Connect what you already run. Everything is optional." />

      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(250px,1fr))]">
        {CONNECTORS.map((c) => (
          <Card padded key={c.k} className="flex flex-col">
            <Inline gap={10} className="mb-2">
              <ConnectorIcon>{c.icon}</ConnectorIcon>
              <b className="text-base">{c.n}</b>
              {c.connected ? <Chip kind="v">Connected</Chip> : null}
            </Inline>
            <p className="flex-1 text-13 leading-[1.55]">
              {c.d}
            </p>
            <Btn
              size="sm"
              variant={c.connected ? 'outline' : 'primary'}
              className="mt-2.5 self-start"
              onClick={() => notBuilt(`${VERB[c.cta] ?? 'Connecting'} ${c.n}`, c.needs, exportConnectors)}
            >
              {c.cta}
            </Btn>
          </Card>
        ))}
      </div>

      <Banner
        tone="info"
        title="The Titleflow connection is optional, both ways"
        top={18}
      >
        Title CRM works on its own for any abstracting firm. If you also take work from the Titleflow
        marketplace, connecting means an accepted order lands here ready to assign — and the finished
        report goes back without anyone re-typing it.
        <div className="mt-1 text-13">Not connecting costs you nothing; nothing here depends on it.</div>
      </Banner>
    </>
  )
}

export default function IntegrationsRoute() {
  return (
    <RequireCap cap="config">
      <ErrorBoundary what="Integrations">
        <Integrations />
      </ErrorBoundary>
    </RequireCap>
  )
}
