import { Btn } from '@/shared/ui/Button'
import { SectionHead } from '@/shared/ui/PageHead'
import { fmtDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import type { PettyConfig } from '@/data/types'
import { total, type LedgerRow } from './petty'
import { DataTable } from '@/shared/ui/DataTable'

export function PettyLedger({ rows, cfg, onAdd }: { rows: LedgerRow[]; cfg: PettyConfig; onAdd: () => void }) {
  return (
    <>
      <SectionHead>The ledger</SectionHead>
      <DataTable
        noun="entries"
        min={1020}
        mobile="cards"
        cols={[
          { l: 'Date (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'What for', card: 'primary' },
          { l: 'Who', w: 150, f: 0 },
          { l: 'In', w: 120, f: 0, num: true },
          { l: 'Out', w: 120, f: 0, num: true },
          { l: 'Balance', w: 120, f: 0, num: true, card: 'secondary' },
          { l: 'Voucher', w: 130, f: 0 },
        ]}
        rows={rows.map((e) => {
          const credit = e.kind === 'credit'
          return {
            id: e.id,
            c: [
              { v: fmtDate(e.d), small: true, sort: +e.d },
              {
                v: e.what,
                small: true,
                s: !credit && e.amt > cfg.limit ? `above the ${inr(cfg.limit)} ceiling` : null,
              },
              { v: e.by, small: true },
              { v: credit ? inr(e.amt) : '—', mono: true, tone: credit ? 'ok' : 'gr', sort: credit ? e.amt : undefined },
              { v: credit ? '—' : inr(e.amt), mono: true, tone: 'gr', sort: credit ? undefined : e.amt },
              { v: inr(e.after), mono: true, sort: e.after },
              {
                raw: e.receipt ? (
                  <span className="text-success-text text-13">✓ {e.ref}</span>
                ) : (
                  <span className="text-danger-text text-13">none</span>
                ),
                sort: e.receipt ? e.ref : undefined,
              },
            ],
          }
        })}
        footer={[
          'Total',
          null,
          null,
          inr(total(rows.filter((e) => e.kind === 'credit'))),
          inr(total(rows.filter((e) => e.kind === 'debit'))),
          inr(rows[0]?.after ?? 0),
          null,
        ]}
        emptyText="No entries yet. Start with the opening float."
        emptyAction={
          <Btn size="sm" onClick={onAdd}>
            ＋ First entry
          </Btn>
        }
      />
    </>
  )
}
