import { Anchor } from '@/shared/ui/Anchor'
import { Glyph } from '@/shared/ui/IntentIcon'
import { CopyButton } from '@/shared/ui/CopyButton'

const MAIL = <path d="M2 4h12v8H2ZM2 4.5l6 4.5 6-4.5" />
const PHONE = <path d="M4.5 2 6.5 2 7.5 5 6 6a8 8 0 0 0 4 4l1-1.5 3 1v2a1.5 1.5 0 0 1-1.6 1.5A11.5 11.5 0 0 1 2 3.6 1.5 1.5 0 0 1 3.5 2Z" />

export const telOf = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`

export function ReachLink({ href, icon, children, mono }: { href: string; icon: 'mail' | 'phone'; children: string; mono?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Anchor href={href} className={`inline-flex min-h-6 pointer-coarse:min-h-11 items-center gap-1.5 text-13 text-primary underline-offset-2 hover:underline [&_svg]:size-3.5 [&_svg]:flex-none${mono ? ' font-mono tabular-nums' : ''}`}>
        <Glyph>{icon === 'mail' ? MAIL : PHONE}</Glyph>
        <span className="min-w-0 break-all">{children}</span>
      </Anchor>
      <CopyButton value={children} what={icon === 'mail' ? 'email address' : 'phone number'} />
    </span>
  )
}
