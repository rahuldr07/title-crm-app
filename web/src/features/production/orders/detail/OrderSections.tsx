import type { County } from '@/data/types'
import { isBrokenLink } from '@/domain/counties/links'
import { useCoverage } from '@/domain/counties/counties'
import type { IntakeEvent } from '@/domain/intake/intake.api'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { CopyButton } from '@/shared/ui/CopyButton'
import { IntakeHistory } from '@/shared/ui/IntakeHistory'
import { LinkPill } from '@/shared/ui/LinkPill'
import { WebLink } from '@/shared/ui/WebLink'

export function CountyLinks({ county, place, fold = false }: { county: County | undefined; place: string; fold?: boolean }) {
  const { linkTypes } = useCoverage()
  return (
    <Card id="links" {...(fold ? { collapsible: true, defaultOpen: false } : {})}>
      <CardHead title="County links" />
      <CardBody>
        {county ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {linkTypes.map((t) => {
              const l = county.links[t.k]
              const status = !l?.u ? 'none' : isBrokenLink(l) ? 'broken' : l.s
              return (
                <li key={t.k} className="flex items-center gap-2">
                  <b className="mr-auto min-w-0 wrap-anywhere">{t.n}</b>
                  <LinkPill status={status} />
                  {l?.u ? (
                    <>
                      <WebLink address={l.u} icon={`Open ${t.n} for ${county.n}: ${l.u}`} />
                      <CopyButton value={l.u} what={`${t.n} link`} />
                    </>
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="m-0 text-13">{place} is not in the county record, so there are no links for it yet. Counties adds it.</p>
        )}
      </CardBody>
    </Card>
  )
}

export function MailHistory({ events }: { events: readonly IntakeEvent[] }) {
  return (
    <Card id="mail" collapsible defaultOpen={false}>
      <CardHead title="From the mail" />
      <CardBody>
        <IntakeHistory events={events} />
      </CardBody>
    </Card>
  )
}
