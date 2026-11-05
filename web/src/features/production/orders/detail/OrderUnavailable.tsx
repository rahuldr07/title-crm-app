import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { Note } from '@/shared/ui/Layout'

export function NotYourOrder({ who, orderId, holder, stage, onBack }: { who: string; orderId: string; holder: string | null; stage: string | null; onBack: () => void }) {
  return (
    <>
      <PageHead parent={{ to: '/mywork', label: 'My work' }} title="Not one of yours" sub={`${who} is not on ${orderId}`} />
      <Card padded className="max-w-140">
        <Note size="body" margin={0}>
          Your account sees the orders you are working.{' '}
          {holder ? `${orderId} is with ${holder} at the moment. ` : stage ? `Nobody is on ${stage} for ${orderId} yet. ` : `Nobody is on ${orderId} yet. `}
          If it should be yours, ask whoever runs your department to assign it to you.
        </Note>
        <div className="mt-3.5">
          <Btn onClick={onBack}>Back to my queue</Btn>
        </div>
      </Card>
    </>
  )
}
