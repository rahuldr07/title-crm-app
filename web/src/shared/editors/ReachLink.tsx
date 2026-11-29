import { Anchor } from '@/shared/ui/Anchor'
import { Icon } from '@/shared/ui/Icon'
import { CopyButton } from '@/shared/ui/CopyButton'

export const telOf = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`

export function ReachLink({ href, icon, children, mono }: { href: string; icon: 'mail' | 'phone'; children: string; mono?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Anchor href={href} className={`inline-flex min-h-6 pointer-coarse:min-h-11 items-center gap-1.5 text-13 text-primary underline-offset-2 hover:underline [&_svg]:size-3.5 [&_svg]:flex-none${mono ? ' font-mono tabular-nums' : ''}`}>
        <Icon name={icon} />
        <span className="min-w-0 break-all">{children}</span>
      </Anchor>
      <CopyButton value={children} what={icon === 'mail' ? 'email address' : 'phone number'} />
    </span>
  )
}
