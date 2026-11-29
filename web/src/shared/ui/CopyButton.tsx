import { Icon } from '@/shared/ui/Icon'
import { IconButton } from './Button'
import { useCopy } from './useCopy'

export function CopyButton({ value, what }: { value: string; what: string }) {
  const { done, copy } = useCopy()
  return (
    <IconButton
      size="icon"
      label={done ? `Copied ${what}` : `Copy ${what}`}
      data-done={done ? '' : undefined}
      className="tf-copy h-7 w-7 align-middle"
      onClick={() => copy(value, what)}
    >
      <Icon name="copy" className="tf-copy__icon tf-copy__base" />
      <Icon name="check" className="tf-copy__icon tf-copy__done" />
    </IconButton>
  )
}
