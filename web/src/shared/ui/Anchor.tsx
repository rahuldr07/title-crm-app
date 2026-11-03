import type { ComponentProps, MouseEvent, ReactNode } from 'react'
import { buttonVariants } from './primitives/button'

type AnchorProps = Omit<ComponentProps<'a'>, 'href' | 'target' | 'rel'> & { href: string; children: ReactNode }

export function Anchor({ href, children, ...rest }: AnchorProps) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  )
}

export function MailLink({ address }: { address: string }) {
  return (
    <a className="text-primary" href={`mailto:${address}`}>
      {address}
    </a>
  )
}

export function MailButton({ href, onClick, children }: { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void; children: ReactNode }) {
  return (
    <a className={buttonVariants({ variant: 'primary' })} href={href} onClick={onClick}>
      {children}
    </a>
  )
}
