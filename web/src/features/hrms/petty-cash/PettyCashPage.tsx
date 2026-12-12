import { useMemo, useRef } from 'react'
import { useVariant } from '@/shared/lib/appearance'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { focusElement } from '@/shared/ui/focus'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { daysSince, fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { inr } from '@/domain/company/money'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { countDue, lastCount, ledgerCsvRows, overCeiling, pettyGlance, pettyLedger, shortWords, total, unvouched } from './petty'
import { countRefusal, recordCount, recordEntry, useBox } from './pettyStore'
import { EntryForm } from '@/features/hrms/petty-cash/forms/EntryForm'
import { CountForm } from '@/features/hrms/petty-cash/forms/CountForm'
import { PettyCounts } from './PettyCounts'
import { PettyLedger } from './PettyLedger'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { Inline, Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePettyBook } from '@/domain/pettyCash/pettyBook'
import { ServerPetty } from './server/ServerPetty'

const LOW = 0.2

function PettyCash() {
  const reference = useVariant() === 'reference'
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const { entries, counts, cfg } = useBox()
  const countsPanel = useRef<HTMLDivElement>(null)
  const rules = useRulesLink('petty', true)

  const ledger = useMemo(() => pettyLedger(entries), [entries])
  const balance = ledger.at(-1)?.after ?? 0
  const noReceipt = useMemo(() => unvouched(entries), [entries])
  const overLimit = useMemo(() => overCeiling(entries, cfg), [entries, cfg])
  const glance = pettyGlance(entries, counts, now())
  const last = lastCount(counts)
  const due = countDue(counts, cfg)

  const focusCounts = () => focusElement(countsPanel.current)

  const addEntry = () =>
    openModal({
      title: 'Petty cash entry',
      body: (
        <EntryForm
          balance={balance}
          cfg={cfg}
          onCancel={closeModal}
          onSubmit={(entry) => {
            const saved = recordEntry(me, entry)
            if (typeof saved === 'string') return saved
            closeModal()
            toast({
              title: 'Entry recorded',
              rec: saved.what,
              text: `Balance ${inr(saved.kind === 'credit' ? balance + saved.amt : balance - saved.amt)}`,
            })
            return null
          }}
        />
      ),
    })

  const openCount = () =>
    openModal({
      title: reference ? 'Count cash' : 'Count the box',
      body: (
        <CountForm
          expected={balance}
          countedBy={me.n}
          onCancel={closeModal}
          onSubmit={(count) => {
            const refused = recordCount(me, count)
            if (refused) return refused
            closeModal()
            toast({
              title: count.counted === balance ? 'Count matches the ledger' : 'Count recorded with a difference',
              rec: fmtDate(count.d),
            })
            return null
          }}
        />
      ),
    })

  const showBalance = () =>
    openModal({
      title: 'What the box should hold',
      body: (
        <>
          <List>
            <ListItem
              icon={<span className="text-success-text text-base">✓</span>}
              title="Put in"
              detail={`${entries.filter((e) => e.kind === 'credit').length} top-ups including the opening float`}
              right={
                <span className="font-mono tabular-nums text-success-text">
                  {inr(total(entries.filter((e) => e.kind === 'credit')))}
                </span>
              }
            />
            <ListItem
              icon={<span className="text-danger-text text-base">⚑</span>}
              title="Paid out"
              detail={`${entries.filter((e) => e.kind === 'debit').length} payments`}
              right={
                <span className="font-mono tabular-nums text-danger-text">
                  −{inr(total(entries.filter((e) => e.kind === 'debit')))}
                </span>
              }
            />
          </List>
          <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0.5 text-base border-t border-t-border mt-2.5">
            <b>Should be in the box</b>
            <b className="font-mono tabular-nums">{inr(balance)}</b>
          </Inline>
          <Note margin="14px 0 0">
            <b>Previous + credit − debit = new balance</b>, checked on every single row.{' '}
            {last
              ? `Last actually counted on ${fmtDate(last.d)} by ${last.by}.`
              : 'Nobody has counted it yet.'}{' '}
            Until someone independent counts it, this is a figure rather than a fact.
          </Note>
        </>
      ),
      footer: (
        <>
          <Btn
            variant="outline"
            disabled={!!countRefusal(me)}
            why={countRefusal(me) ?? ''}
            onClick={() => {
              closeModal()
              openCount()
            }}
          >
            {reference ? 'Count cash' : 'Count the box'}
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })

  const exportLedger = () => {
    const out = downloadCSV(csvName('petty-cash'), ledgerCsvRows(ledger))
    toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} rows` })
  }

  const rows = [...ledger].reverse()
  const spentSince = total(entries.filter((e) => e.kind === 'debit' && (!last || e.d > last.d)))
  const dueCard = due ? (
    <Card padded className={reference ? 'mt-(--stack) bg-accent-soft' : 'mt-(--stack)'}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_18rem]">
          <h2 className="tf-heading">{reference ? 'Cash count is due' : 'A count is due'}</h2>
          {reference ? (
            <p className="mt-1 text-sm text-ink2">Count the cash and compare it with the recorded balance.</p>
          ) : (
            <p className="mt-1 text-sm text-warning-text">
              {last ? `Last counted ${fmtDate(last.d)} IST, ${daysSince(last.d)} days ago` : 'Nobody has counted the box yet'} · counted every {cfg.countEvery}
            </p>
          )}
        </div>
        <Btn onClick={openCount} disabled={!!countRefusal(me)} why={countRefusal(me) ?? ''}>
          {reference ? 'Count cash' : 'Count the box'}
        </Btn>
      </div>
    </Card>
  ) : null

  return (
    <>
      <PageHead
        band
        title="Petty cash"
        sub={`${cfg.custodian} holds the box · counted every ${cfg.countEvery} · All times IST`}
        more={[{ label: 'Export the ledger', onSelect: exportLedger }, ...rules]}
        actions={
          <>
            {due ? null : (
              <Btn variant="outline" onClick={openCount} disabled={!!countRefusal(me)} why={countRefusal(me) ?? ''}>
                {reference ? 'Count cash' : 'Count the box'}
              </Btn>
            )}
            <Btn variant={due ? 'outline' : 'primary'} onClick={addEntry}>
              {reference ? '＋ Add an entry' : 'Add an entry'}
            </Btn>
          </>
        }
        figures={
          <Kpis>
            <Kpi
              title={reference ? 'Cash available' : 'In the box now'}
              value={inr(glance.inBox)}
              valueTone={balance < cfg.float * LOW ? 'warn' : undefined}
              tone={balance < cfg.float * LOW ? 'warn' : undefined}
              detail={`${reference ? 'Cash fund' : 'float'} ${inr(cfg.float)}`}
              icon="›"
              hint="How this balance is arrived at"
              onClick={showBalance}
            />
            <Kpi title={reference ? 'Spent since last count' : 'Spent since the last count'} value={inr(spentSince)} detail={last ? `${reference ? 'Since' : 'since'} ${fmtDate(last.d)} IST` : reference ? 'Paid out of the box' : 'paid out of the box'} />
            <Kpi
              title="Last counted"
              value={glance.lastCount ? fmtDate(glance.lastCount) : 'never'}
              tone={due ? 'warn' : undefined}
              detail={
                reference
                  ? last ? `${daysSince(last.d)} days ago${due ? '' : ` · by ${last.by}`}` : 'Never counted'
                  : `IST · ${due ? `${last ? `${daysSince(last.d)} days ago · ` : ''}a count is due` : last ? `by ${last.by}` : 'never counted'}`
              }
              detailTone={due ? 'warn' : undefined}
              icon="›"
              hint="Every count of the box"
              onClick={focusCounts}
            />
            <Kpi
              title={reference ? 'Last cash check' : 'At the last count'}
              value={glance.short === null ? '—' : glance.short ? `${shortWords(glance.short)} ${inr(Math.abs(glance.short))}` : 'Matched'}
              tone={glance.short ? 'bad' : glance.short === 0 && reference ? 'ok' : undefined}
              detail={glance.short === null ? (reference ? 'Not counted yet' : 'not counted yet') : reference ? 'Compared with cash records' : 'against the ledger'}
            />
          </Kpis>
        }
      />

      {dueCard}

      {noReceipt.length ? (
        <Banner tone="warning" top={16}>
          {noReceipt.length} payment{noReceipt.length === 1 ? '' : 's'} with no receipt, {inr(total(noReceipt))} in all. {reference ? 'Missing receipts are marked in the table.' : 'The ledger marks each one.'}
        </Banner>
      ) : null}

      {overLimit.length ? (
        <Banner tone="warning" top={16}>
          {overLimit.length} payment{overLimit.length === 1 ? '' : 's'} above the {inr(cfg.limit)} cash ceiling should have gone by bank transfer.
        </Banner>
      ) : null}

      <PettyLedger rows={rows} cfg={cfg} onAdd={addEntry} />

      <div className="mt-4.5">
        <PettyCounts counts={counts} entries={entries} panelRef={countsPanel} />
      </div>
    </>
  )
}

export default function PettyCashRoute() {
  const book = usePettyBook()
  const seed = (
    <RequireCap cap="pricing" words="see petty cash">
      <ErrorBoundary what="Petty cash">
        <PettyCash />
      </ErrorBoundary>
    </RequireCap>
  )
  return (
    <ErrorBoundary what="Petty cash">
      <ServerScreen title="Petty cash" needs={['petty_cash.view']} connected={book.server} server={<ServerPetty />} seed={seed} />
    </ErrorBoundary>
  )
}
