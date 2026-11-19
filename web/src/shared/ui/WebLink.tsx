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

export function OpenLink({ address, label }: { address: string; label: string }) {
  const href = webHref(address)
  if (!href) return null
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} (opens in a new tab)`}
      title={address}
      className="tf-btn tf-btn--ghost tf-btn--icon h-7 w-7 align-middle pointer-coarse:h-11 pointer-coarse:w-11 max-[639px]:h-11 max-[639px]:w-11"
    >
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M12 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" />
      </svg>
    </a>
  )
}
