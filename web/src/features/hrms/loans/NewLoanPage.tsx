import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLoansBook } from '@/domain/loans/loansBook'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import { LoanAskForm } from '@/shared/editors/requests/LoanAskForm'

function NewLoan() {
  const go = useGo()
  const { toast } = useUi()
  return (
    <>
      <PageHead band parent={{ to: '/me/pay', search: { part: 'loans' }, label: 'Loans & advances' }} title="New request" />
      <Card padded>
        <LoanAskForm
          onDone={(loanId) => {
            toast({ title: 'Request sent', text: 'It goes to whoever decides it.' })
            go({ to: '/me/pay/loans/$loanId', params: { loanId } })
          }}
          onCancel={() => go({ to: '/me/pay', search: { part: 'loans' } })}
        />
      </Card>
    </>
  )
}

export default function NewLoanRoute() {
  const book = useLoansBook()
  return <ServerScreen title="New request" needs={['loans.request']} connected={book.server} server={<NewLoan />} seed={<NewLoan />} />
}
