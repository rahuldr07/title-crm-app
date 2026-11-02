import { Btn } from '@/shared/ui/Button'
import { SectionHead } from '@/shared/ui/PageHead'
import { fmtDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import type { PettyConfig } from '@/data/types'
import type { LedgerRow } from './petty'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

export function PettyLedger({ rows, cfg, onAdd }: { rows: LedgerRow[]; cfg: PettyConfig; onAdd: () => void }) {
  return (
    <>
      <SectionHead>The ledger</SectionHead>
      <DataTable
        noun="entries"
        min={1020}
        cols={[
          { l: 'Date', w: 105, f: 0 },
          { l: 'What for' },
          { l: 'Who', w: 150, f: 0 },
          { l: 'Credit', w: 120, f: 0 },
          { l: 'Debit', w: 120, f: 0 },
          { l: 'Balance', w: 120, f: 0 },
          { l: 'Voucher', w: 130, f: 0 },
        ]}
        rows={rows.map((e) => {
          const credit = e.kind === 'credit'
          return {
            id: e.id,
            c: [
              { v: fmtDate(e.d), mono: true, small: true, sort: +e.d },
              {
                v: e.what,
                small: true,
                s: !credit && e.amt > cfg.limit ? `above the ${inr(cfg.limit)} ceiling` : null,
              },
              { v: e.by, small: true },
              { v: credit ? inr(e.amt) : '—', mono: true, tone: credit ? 'ok' : 'gr', sort: credit ? e.amt : undefined },
              { v: credit ? '—' : inr(e.amt), mono: true, tone: credit ? 'gr' : 'warn', sort: credit ? undefined : e.amt },
              { raw: <div className="v mono font-[650]">{inr(e.after)}</div>, s: `was ${inr(e.before)}`, sort: e.after },
              {
                raw: e.receipt ? (
                  <span className="ok text-small">✓ {e.ref}</span>
                ) : (
                  <span className="bad text-small">none</span>
                ),
                sort: e.receipt ? e.ref : undefined,
              },
            ],
          }
        })}
        emptyText="No entries yet. The first one is normally the opening float going in — until then the box holds nothing and there is nothing to reconcile."
        emptyAction={
          <Btn size="sm" onClick={onAdd}>
            ＋ First entry
          </Btn>
        }
      />
      <Note top={10}>
        Every row shows the balance before and after, because{' '}
        <b>previous + credit − debit = new balance</b> is the only check that catches a mistake at
        the moment it is made rather than at the month end. The running figure is computed from the
        entries — there is nowhere to type it.
      </Note>
    </>
  )
}
