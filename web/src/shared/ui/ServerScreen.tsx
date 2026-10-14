import type { ReactNode } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { screenChoice } from '@/domain/auth/screenChoice'
import { Card } from './Card'
import { Empty } from './Banner'
import { Note } from './Layout'
import { PageHead } from './PageHead'

interface Props {
  title: string
  needs: readonly string[]
  connected: boolean
  server: ReactNode
  seed: ReactNode
}

export function ServerScreen({ title, needs, connected, server, seed }: Props) {
  const { authority, account } = useSession()
  const choice = screenChoice({ authority, held: account?.capabilities ?? [], needs, connected })
  if (choice.kind === 'server') return <>{server}</>
  if (choice.kind === 'seed') return <>{seed}</>
  if (choice.kind === 'loading') {
    return (
      <>
        <PageHead title={title} />
        <Note top={12}>Loading {title.toLowerCase()} from the server.</Note>
      </>
    )
  }
  return (
    <>
      <PageHead title={title} />
      <Card>
        <Empty icon="⊘">
          {title} needs {choice.needs.map((n) => `“${n}”`).join(' and ')} on your account, and the server has not given {choice.needs.length === 1 ? 'it' : 'them'}. Ask a company admin to change your role if you should be able to see it.
        </Empty>
      </Card>
    </>
  )
}
