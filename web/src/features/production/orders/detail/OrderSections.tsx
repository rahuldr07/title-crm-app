import type { ReactNode } from 'react'
import type { County } from '@/data/types'
import { isBrokenLink } from '@/domain/counties/links'
import { useCoverage } from '@/domain/counties/counties'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { CopyButton } from '@/shared/ui/CopyButton'
import { KeyValues } from '@/shared/ui/DetailList'
import { LinkPill } from '@/shared/ui/LinkPill'
import { OpenLink } from '@/shared/ui/WebLink'

export type Rows = [ReactNode, ReactNode][]

export function FactCard({ id, title, rows, children }: { id: string; title: string; rows: Rows; children?: ReactNode }) {
  return (
    <Card id={id} collapsible>
      <CardHead title={title} />
      <CardBody>
        <KeyValues rows={rows} />
        {children}
      </CardBody>
    </Card>
  )
}

export function CountyLinks({ county, place }: { county: County | undefined; place: string }) {
  const { linkTypes } = useCoverage()
  return (
    <Card id="links" collapsible>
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
                      <OpenLink address={l.u} label={`Open ${t.n} for ${county.n}: ${l.u}`} />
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
