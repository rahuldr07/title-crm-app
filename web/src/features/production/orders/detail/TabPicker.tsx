import { Select } from '@/shared/ui/Controls'

export function TabPicker<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="mb-4 min-[640px]:hidden">
      <Select label="Section of the order" className="w-full" value={value} onChange={onChange} options={tabs.map((t) => [t, t] as const)} />
    </div>
  )
}
