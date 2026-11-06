import { useMemo, useRef } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { focusElement } from '@/shared/ui/focus'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { List, ListItem } from '@/shared/ui/List'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { daysSince, fmtDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import {
  countDue,
  lastCount,
  ledgerCsvRows,
  overCeiling,
  pettyLedger,
  spentWithin,
  total,
  unvouched,
} from './petty'
import { countRefusal, recordCount, recordEntry, useBox } from './pettyStore'
import { EntryForm } from '@/features/hrms/petty-cash/forms/EntryForm'
import { CountForm } from '@/features/hrms/petty-cash/forms/CountForm'
import { PettyCounts } from './PettyCounts'
import { PettyLedger } from './PettyLedger'
import { PettySettings } from './PettySettings'
import { Inline, Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePettyBook } from '@/domain/pettyCash/pettyBook'
import { ServerPetty } from './server/ServerPetty'

const LOW = 0.2

function PettyCash() {
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const { entries, counts, cfg } = useBox()
  const countsPanel = useRef<HTMLDivElement>(null)

  const ledger = useMemo(() => pettyLedger(entries), [entries])
  const balance = ledger.at(-1)?.after ?? 0
  const noReceipt = useMemo(() => unvouched(entries), [entries])
  const overLimit = useMemo(() => overCeiling(entries, cfg), [entries, cfg])
  const recent = useMemo(() => spentWithin(entries), [entries])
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
      title: 'Count the box',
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
              icon={<span className="text-success-strong text-base">✓</span>}
              title="Put in"
              detail={`${entries.filter((e) => e.kind === 'credit').length} top-ups including the opening float`}
              right={
                <span className="font-mono tabular-nums text-success-strong">
                  {inr(total(entries.filter((e) => e.kind === 'credit')))}
                </span>
              }
            />
            <ListItem
              icon={<span className="text-destructive-strong text-base">⚑</span>}
              title="Paid out"
              detail={`${entries.filter((e) => e.kind === 'debit').length} payments`}
              right={
                <span className="font-mono tabular-nums text-destructive-strong">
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
            Count the box
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })

  const showSpent = () =>
    openModal({
      title: `Paid out in the last 30 days — ${inr(total(recent))}`,
      body: (
        <>
          {recent.length ? (
            <List>
              {[...recent]
                .sort((a, b) => b.d.getTime() - a.d.getTime())
                .map((e) => {
                  const bad = !e.receipt || e.amt > cfg.limit
                  return (
                    <ListItem
                      key={e.id}
                      icon={<span className={`${bad ? 'text-destructive-strong' : 'text-success-strong'} text-base`}>{bad ? '⚑' : '✓'}</span>}
                      title={e.what}
                      detail={`${fmtDate(e.d)} · ${e.by}${
                        e.receipt ? ` · voucher ${e.ref}` : ' · no voucher'
                      }`}
                      right={<span className="font-mono tabular-nums">{inr(e.amt)}</span>}
                    />
                  )
                })}
            </List>
          ) : (
            <Note size="body" margin={0}>
              Nothing has been paid out of the box in the last 30 days.
            </Note>
          )}
          <Note margin="14px 0 0">
            Anything above the {inr(cfg.limit)} ceiling should have gone by bank transfer against an
            invoice, so there is a second record of it.
          </Note>
        </>
      ),
    })

  const showUnvouched = () =>
    openModal({
      title: `Paid out with no receipt — ${noReceipt.length}`,
      body: (
        <>
          {noReceipt.length ? (
            <List>
              {noReceipt.map((e) => (
                <ListItem
                  key={e.id}
                  icon={<span className="text-destructive-strong text-base">⚑</span>}
                  title={e.what}
                  detail={`${fmtDate(e.d)} · ${e.by}`}
                  right={<span className="font-mono tabular-nums text-destructive-strong">{inr(e.amt)}</span>}
                />
              ))}
            </List>
          ) : (
            <Note size="body" margin={0}>
              Every payment has a voucher against it.
            </Note>
          )}
          <Note margin="14px 0 0">
            Cash paid out without a voucher is the entry an auditor asks about first, and the one
            nobody remembers.
          </Note>
        </>
      ),
    })

  const exportLedger = () => {
    const out = downloadCSV(csvName('petty-cash'), ledgerCsvRows(ledger))
    toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} rows` })
  }

  const rows = [...ledger].reverse()

  return (
    <>
      <PageHead
        title="Petty cash"
        sub={`${cfg.custodian} holds the box · counted every ${cfg.countEvery}`}
        actions={
          <>
            <Btn variant="outline" onClick={exportLedger}>
              Export
            </Btn>
            {due ? null : (
              <Btn variant="outline" onClick={openCount} disabled={!!countRefusal(me)} why={countRefusal(me) ?? ''}>
                Count the box
              </Btn>
            )}
            <Btn onClick={addEntry}>＋ Entry</Btn>
          </>
        }
      />

      <Kpis>
        <Kpi
          title="In the box, on paper"
          value={inr(balance)}
          valueSize="var(--text-page)"
          valueTone={balance < cfg.float * LOW ? 'warn' : undefined}
          tone={balance < cfg.float * LOW ? 'warn' : undefined}
          detail={`float ${inr(cfg.float)}`}
          icon="›"
          hint="How this balance is arrived at"
          onClick={showBalance}
        />
        <Kpi
          title="Spent in 30 days"
          value={inr(total(recent))}
          valueSize="var(--text-page)"
          detail={`${recent.length} payment${recent.length === 1 ? '' : 's'}`}
          icon="›"
          hint="Every payment in the window"
          onClick={showSpent}
        />
        <Kpi
          title="Without a receipt"
          value={noReceipt.length}
          valueTone={noReceipt.length ? 'bad' : 'ok'}
          tone={noReceipt.length ? 'bad' : undefined}
          detail={`${inr(total(noReceipt))} unvouched`}
          icon="›"
          hint="The unvouched payments"
          onClick={showUnvouched}
        />
        <Kpi
          title="Last counted"
          value={last ? fmtDate(last.d) : 'never'}
          valueSize="var(--text-lg)"
          tone={due ? 'warn' : undefined}
          detail={due ? 'a count is due' : last ? `by ${last.by}` : undefined}
          detailTone={due ? 'warn' : undefined}
          icon="›"
          hint="Every count of the box"
          onClick={focusCounts}
        />
      </Kpis>

      {due || noReceipt.length || overLimit.length ? (
        <Banner
          tone="warning"
          title="Needs attention"
          top={16}
          action={
            due ? (
              <Btn variant="outline" onClick={openCount} disabled={!!countRefusal(me)} why={countRefusal(me) ?? ''}>
                Count the box
              </Btn>
            ) : undefined
          }
        >
          {due ? <div>Nobody has counted the box for {last ? daysSince(last.d) : '—'} days, so the {inr(balance)} on paper is a figure rather than a fact.</div> : null}
          {noReceipt.length ? (
            <div>
              {noReceipt.length} payment{noReceipt.length === 1 ? '' : 's'} with no receipt — {inr(total(noReceipt))}. Open “Without a receipt” above to see them.
            </div>
          ) : null}
          {overLimit.length ? (
            <div>
              {overLimit.length} payment{overLimit.length === 1 ? '' : 's'} above the {inr(cfg.limit)} cash ceiling, which should have gone by bank transfer.
            </div>
          ) : null}
        </Banner>
      ) : null}

      <PettyLedger rows={rows} cfg={cfg} onAdd={addEntry} />

      <div className="mt-4.5 grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px]">
        <PettyCounts counts={counts} entries={entries} panelRef={countsPanel} />
        <PettySettings cfg={cfg} />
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
