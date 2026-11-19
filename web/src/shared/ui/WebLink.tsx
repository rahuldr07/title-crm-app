import { webHref } from '@/shared/lib/format'

const ROW = 'pointer-coarse:flex pointer-coarse:min-h-(--row-h) pointer-coarse:min-[640px]:items-center max-[639px]:flex max-[639px]:min-h-(--row-h) max-[639px]:items-baseline max-[639px]:pt-0'

export function WebLink({ address, children, about, row }: { address: string; children?: string; about?: string; row?: boolean }) {
  const href = webHref(address)
  const text = children ?? address
  if (!href) return <>{text}</>
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={row ? ROW : undefined}>
      {text}
      <span aria-hidden="true">{'\u00a0'}↗</span>
      <span className="sr-only">{about ? ` ${about}` : ''} (opens in a new tab)</span>
    </a>
  )
}
