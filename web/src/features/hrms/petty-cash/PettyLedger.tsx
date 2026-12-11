import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { SectionHead } from '@/shared/ui/PageHead'
import { fmtDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import type { PettyConfig } from '@/data/types'
import { total, type LedgerRow } from './petty'
import { DataTable } from '@/shared/ui/DataTable'

export function PettyLedger({ rows, cfg, onAdd }: { rows: LedgerRow[]; cfg: PettyConfig; onAdd: () => void }) {
  return (
    <>
      <SectionHead>Cash transactions</SectionHead>
      <DataTable
        noun="entries"
        min={760}
        mobile="cards"
        cols={[
          { l: 'Date (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'Purpose', card: 'primary' },
          { l: 'Person', w: 140, f: 0 },
          { l: 'Amount', w: 130, f: 0, num: true },
          { l: 'Balance', w: 120, f: 0, num: true, card: 'secondary' },
          { l: 'Voucher', w: 140, f: 0 },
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
              { v: credit ? `+${inr(e.amt)}` : `−${inr(e.amt)}`, mono: true, tone: credit ? 'ok' : undefined, sort: credit ? e.amt : -e.amt },
              { v: inr(e.after), mono: true, sort: e.after },
              {
                raw: e.receipt ? (
                  <Chip kind="v">{e.ref}</Chip>
                ) : (
                  <Chip kind="d">Missing receipt</Chip>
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
          `+${inr(total(rows.filter((e) => e.kind === 'credit')))} −${inr(total(rows.filter((e) => e.kind === 'debit')))}`,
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
