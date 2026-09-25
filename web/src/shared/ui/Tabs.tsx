import { createContext, use, type CSSProperties, type ReactNode } from 'react'
import { FieldContext } from './fieldContext'
import { Tabs as Root, TabsContent, TabsList, TabsTrigger } from './primitives/tabs'
import { ToggleGroup, ToggleGroupItem } from './primitives/toggle-group'
import { useTitlePart } from '@/shared/hooks/useTitlePart'

const InsideTabs = createContext(false)

export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  style,
}: {
  options: readonly (readonly [T, ReactNode])[]
  value: T
  onChange: (v: T) => void
  label?: string
  style?: CSSProperties
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v as T)
      }}
      aria-label={label}
      aria-labelledby={use(FieldContext)?.labelId}
      style={style}
    >
      {options.map(([v, text]) => (
        <ToggleGroupItem key={v} value={v}>
          {text}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  children,
}: {
  tabs: (T | [T, number | null])[]
  value: T
  onChange: (v: T) => void
  children?: ReactNode
}) {
  const nested = use(InsideTabs)
  useTitlePart('tab', value, !nested)
  const names = tabs.map((t) => (Array.isArray(t) ? t[0] : t))
  const current = String(names.indexOf(value))

  return (
    <Root
      value={current}
      onValueChange={(i) => {
        const name = names[Number(i)]
        if (name !== undefined) onChange(name)
      }}
    >
      <TabsList>
        {tabs.map((t, i) => {
          const [name, badge] = Array.isArray(t) ? t : [t, null]
          return (
            <TabsTrigger key={name} value={String(i)}>
              {name}
              {badge ? (
                <span className="grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-mini font-bold text-white dark:text-bg">
                  {badge}
                </span>
              ) : null}
            </TabsTrigger>
          )
        })}
      </TabsList>
      {children === undefined ? null : (
        <TabsContent value={current}>
          <InsideTabs value>{children}</InsideTabs>
        </TabsContent>
      )}
    </Root>
  )
}
