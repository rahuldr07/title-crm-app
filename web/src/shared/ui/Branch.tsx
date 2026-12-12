import type { KeyboardEvent, ReactNode } from 'react'
import { Icon } from './Icon'

export function Branch({ id, level, title, meta, open, onToggle, children }: { id: string; level: 3 | 4; title: ReactNode; meta?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  const Head = level === 3 ? 'h3' : 'h4'
  const turn = (e: KeyboardEvent) => {
    if ((e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open)) {
      e.preventDefault()
      onToggle()
    }
  }
  return (
    <li>
      <div className={level === 4 ? 'grid items-center gap-x-4 gap-y-1 py-1 sm:grid-cols-[12rem_1fr]' : 'flex flex-wrap items-center gap-x-4 gap-y-1 py-1'}>
        <Head className={level === 3 ? 'font-semibold' : 'min-w-0 font-medium'}>
          <button type="button" className="tf-panel__fold max-w-full" aria-expanded={open} aria-controls={id} onClick={onToggle} onKeyDown={turn}>
            <Icon name="down" />
            <span className="truncate" title={typeof title === 'string' ? title : undefined}>
              {title}
            </span>
          </button>
        </Head>
        {meta}
      </div>
      <ul id={id} hidden={!open} className="ml-2 grid gap-1 border-l border-border pb-2 pl-4">
        {children}
      </ul>
    </li>
  )
}
