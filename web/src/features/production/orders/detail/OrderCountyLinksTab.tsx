import { Btn } from '@/shared/ui/Button'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { FixLink } from '@/shared/ui/FixLink'
import { WebLink } from '@/shared/ui/WebLink'
import { CopyButton } from '@/shared/ui/CopyButton'
import { useUi } from '@/shared/ui/UiProvider'
import type { Go } from '@/shared/hooks/useGo'
import type { County, LinkType } from '@/data/types'
import { LSTATE, isBrokenLink, lastCheckAge, linkGaps } from '@/domain/counties/links'
import { countyRefusal, useCoverage } from '@/domain/counties/counties'
import { useSession } from '@/domain/auth/SessionProvider'
import { daysSince } from '@/shared/lib/format'
import { blockedBy } from '@/shared/lib/buttonProps'

interface Props {
  co: string
  st: string
  county: County | undefined
  navigate: Go
}

export function OrderCountyLinksTab({ co, st, county, navigate }: Props) {
  const { linkTypes, check } = useCoverage()
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const locked = countyRefusal(me)
  const gaps = county ? linkGaps(county) : null
  const names = (list: readonly { n: string }[]) => list.map((t) => t.n).join(', ')
  const fix = (c: County, t: LinkType) =>
    openModal({
      title: `${t.n} link for ${c.n}, ${c.st}`,
      body: (
        <FixLink
          county={c}
          type={t}
          onCancel={closeModal}
          onDone={(spec) => {
            closeModal()
            toast(spec)
          }}
        />
      ),
    })
  return (
    <Card>
      <CardHead title={`Research links · ${co}, ${st}`} />
      {county ? (
        <>
          <List bare>
            {linkTypes.map((t) => {
              const l = county.links[t.k]
              const status = l?.s ?? 'none'
              const broken = !!l && isBrokenLink(l)
              return (
                <ListItem
                  key={t.k}
                  wrap
                  title={
                    <>
                      {t.n} {status === 'ok' ? null : <Chip kind={status === 'none' ? 'r' : LSTATE[status][1]}>{LSTATE[status][0]}</Chip>}
                    </>
                  }
                  detail={
                    l?.u ? (
                      <span className="wrap-anywhere [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center">
                        <WebLink address={l.u} about={`${t.n} for ${county.n}`} /> <CopyButton value={l.u} what={`${t.n} link`} />
                        {l.err ? <span className="block text-warning-strong">{`${l.err}, for ${l.since ? `${daysSince(l.since)} days` : 'a short while'}`}</span> : null}
                      </span>
                    ) : (
                      'Nothing on file'
                    )
                  }
                  right={
                    !l?.u || broken ? (
                      <Btn variant="outline" size="sm" className="text-warning-strong" {...blockedBy(locked)} onClick={() => fix(county, t)}>
                        {l?.u ? `Fix ${t.n} link` : `Add ${t.n} link`}
                      </Btn>
                    ) : null
                  }
                />
              )
            })}
          </List>
          <div className="px-4 pb-4">
            {gaps && (gaps.missing.length || gaps.broken.length) ? (
              <Banner tone="warning" title="Links missing or failing" margin="16px 0 0">
                {gaps.missing.length ? <>Not on file: {names(gaps.missing)}. </> : null}
                {gaps.broken.length ? <>Failing the link check: {names(gaps.broken)}. </> : null}
                Checked every {check.every} {check.every === 1 ? 'day' : 'days'}; last run {lastCheckAge() ?? 'never'}.
              </Banner>
            ) : (
              <p className="text-success-strong text-13 mt-3">All {linkTypes.length} links working at the last check.</p>
            )}
          </div>
        </>
      ) : (
        <Empty
          icon="◈"
          action={
            <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/counties' })}>
              Add the county
            </Btn>
          }
        >
          {co}, {st} is not in your county record, so the searcher has no links for it.
        </Empty>
      )}
    </Card>
  )
}
