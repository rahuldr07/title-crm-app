import { Checkbox } from './Controls'

export function TickAll({ label, all, some, onChange }: { label: string; all: boolean; some: boolean; onChange: () => void }) {
  return (
    <th scope="col" className="tf-table__tick">
      <Checkbox
        label={label}
        checked={all}
        ref={(el: HTMLInputElement | null) => {
          if (el) el.indeterminate = some && !all
        }}
        onChange={onChange}
      />
    </th>
  )
}

export function TickRow({ label, on, onTick }: { label: string; on: boolean; onTick: (range: boolean) => void }) {
  return (
    <td className="tf-table__tick" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Checkbox
        label={label}
        checked={on}
        onClick={(e: React.MouseEvent<HTMLInputElement>) => onTick(e.shiftKey)}
      />
    </td>
  )
}
