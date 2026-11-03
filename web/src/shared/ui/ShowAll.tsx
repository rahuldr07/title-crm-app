import type { CappedList } from '@/shared/hooks/useCappedList'
import { Btn } from './Button'

export function ShowAll<T>({ list, noun }: { list: CappedList<T>; noun: string }) {
  if (!list.hidden) return null
  return (
    <p className="mt-2.5 flex flex-wrap items-center gap-2.5 text-13">
      <span>
        Showing the first {list.shown.length} of {list.total} {noun}.
      </span>
      <Btn variant="outline" size="sm" onClick={list.showAll}>
        Show all {list.total}
      </Btn>
    </p>
  )
}
