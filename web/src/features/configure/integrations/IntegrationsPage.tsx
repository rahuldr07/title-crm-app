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

const GLYPH: Record<string, string> = {
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
  titleflow: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  quickbooks: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  zapier: 'M13 2 3 14h9l-1 8 10-12h-9z',
  slack: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  county: 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4zM8 2v16M16 6v16',
}

const PLUG = 'M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8z'

function ConnectorIcon({ k }: { k: string }) {
  return (
    <span className="grid size-8 flex-none place-items-center rounded-md bg-tone-brand-soft text-primary">
      <svg
        className="size-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={GLYPH[k] ?? PLUG} />
      </svg>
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
      <PageHead title="Integrations" />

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

      <Banner
        tone="info"
        title="The Titleflow connection is optional, both ways"
        top={18}
      >
        Title CRM works on its own for any abstracting firm. If you also take work from the Titleflow
        marketplace, connecting means an accepted order lands here ready to assign, and the finished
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
