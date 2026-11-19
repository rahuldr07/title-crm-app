import { useSession } from '@/domain/auth/SessionProvider'
import { NoticePreferences } from '@/shared/editors/NoticePreferences'
import { Card } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'

export default function NotificationsSection() {
  const { account } = useSession()
  return (
    <Card padded>
      {account ? (
        <NoticePreferences />
      ) : (
        <Note size="body" margin={0}>
          On demo data every notice shows in the bell. Your choices are kept once the company is on the server.
        </Note>
      )}
    </Card>
  )
}
