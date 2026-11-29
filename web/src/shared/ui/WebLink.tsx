import { Icon } from '@/shared/ui/Icon'
import { webHref } from '@/shared/lib/format'
import { Tip } from './Tip'

const ROW = 'pointer-coarse:flex pointer-coarse:min-h-(--row-h) pointer-coarse:min-[640px]:items-center max-[639px]:flex max-[639px]:min-h-(--row-h) max-[639px]:items-baseline max-[639px]:pt-0'

export function WebLink({ address, children, about, row, icon }: { address: string; children?: string; about?: string; row?: boolean; icon?: string }) {
  const href = webHref(address)
  const text = children ?? address
  if (!href) return icon ? null : <>{text}</>
  if (icon)
    return (
      <Tip text={icon}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${icon} (opens in a new tab)`}
          className="tf-btn tf-btn--ghost tf-btn--icon h-7 w-7 align-middle pointer-coarse:h-11 pointer-coarse:w-11 max-[639px]:h-11 max-[639px]:w-11"
        >
          <Icon name="external" size={16} />
        </a>
      </Tip>
    )
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={row ? ROW : undefined}>
      {text}
      <span aria-hidden="true">{'\u00a0'}↗</span>
      <span className="sr-only">{about ? ` ${about}` : ''} (opens in a new tab)</span>
    </a>
  )
}
