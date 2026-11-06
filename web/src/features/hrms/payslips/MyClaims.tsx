import { Btn } from '@/shared/ui/Button'
import { SectionHead } from '@/shared/ui/PageHead'
import { Inline } from '@/shared/ui/Layout'
import { DataTable } from '@/shared/ui/DataTable'
import { useUi } from '@/shared/ui/UiProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { claimMonth, fileClaim, useClaims } from '@/domain/payroll/claims'
import { inr } from '@/domain/company/money'
import { ClaimForm } from './forms/ClaimForm'

const ST = { pending: ['Waiting', 'r'], approved: ['Approved', 'v'], paid: ['Paid', 'v'], rejected: ['Declined', 'n'] } as const

export function MyClaims() {
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const mine = useClaims().filter((c) => c.who === me.id)
  const month = claimMonth()
  const claim = () =>
    openModal({
      title: 'Claim a reimbursement',
      body: (
        <ClaimForm
          month={month}
          onCancel={closeModal}
          onSubmit={(what, amt) => {
            const { refused } = fileClaim(me, me.id, { what, amt })
            if (refused) return refused
            closeModal()
            toast({ title: 'Claim sent', rec: what, text: `Paid with ${month} once approved.` })
            return null
          }}
        />
      ),
    })
  return (
    <>
      <Inline gap={12} className="flex-wrap justify-between items-center">
        <SectionHead>Your claims</SectionHead>
        <Btn variant="outline" onClick={claim}>Claim a reimbursement</Btn>
      </Inline>
      <DataTable
        noun="claims"
        mobile="cards"
        cols={[
          { l: 'What for', card: 'primary' },
          { l: 'Payslip', w: 120, f: 0, card: 'secondary' },
          { l: 'Amount', w: 120, f: 0, num: true, card: 'secondary' },
          { l: 'Status', w: 120, f: 0, card: 'secondary' },
        ]}
        rows={mine.map((c) => ({
          id: c.id,
          c: [{ v: c.what }, { v: c.mn, mono: true }, { v: inr(c.amt), mono: true, sort: c.amt }, { v: ST[c.st][0], chip: ST[c.st][1] }],
        }))}
        emptyText="No claims yet. Spent your own money on company work? Claim it and it is paid back with your salary."
      />
    </>
  )
}
