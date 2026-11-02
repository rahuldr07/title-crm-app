import { Banner } from './Banner'

export function Fault({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div role="alert">
      <Banner kind="d" icon="⚑" margin="0 0 12px">
        {text}
      </Banner>
    </div>
  )
}
