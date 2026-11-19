import type { ComponentProps, MouseEvent, ReactNode } from 'react'
import { buttonVariants } from './primitives/button'

type AnchorProps = Omit<ComponentProps<'a'>, 'href' | 'target' | 'rel'> & { href: string; go?: () => void; children: ReactNode }

export function Anchor({ href, go, children, ...rest }: AnchorProps) {
  return (
    <a
      href={href}
      {...rest}
      onClick={
        go
          ? (e) => {
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
              e.preventDefault()
              go()
            }
          : rest.onClick
      }
    >
      {children}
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
