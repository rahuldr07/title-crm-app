import { Lock } from './Banner'

export function Fault({ text }: { text: string | null }) {
  if (!text) return null
  return (
    <div className="tf-refusal mb-3" role="alert">
      <Lock />
      <div>{text}</div>
    </div>
  )
}
