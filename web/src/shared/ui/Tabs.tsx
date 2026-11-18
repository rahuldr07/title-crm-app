import { createContext, use, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { FieldContext } from './fieldContext'
import { nameOf, type Named } from './naming'
import { RadioGroup, RadioGroupItem } from './primitives/radio-group'
import { Tabs as Root, TabsContent, TabsList, TabsTrigger } from './primitives/tabs'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { useMoreRight } from '@/shared/hooks/useMoreRight'
import { digitKey } from '@/shared/lib/digitKeys'

const InsideTabs = createContext(false)

export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  field,
  style,
  caption,
}: Named & {
  options: readonly (readonly [T, ReactNode, ReactNode?, ('warning' | 'danger' | undefined)?])[]
  value: T | ''
  onChange: (v: T) => void
  style?: CSSProperties
  caption?: ReactNode
}) {
  const group = (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as T)}
      onKeyDown={(e) => {
        const hit = e.ctrlKey || e.metaKey || e.altKey ? null : digitKey(e.key, options.map(([v]) => v))
        if (!hit) return
        e.preventDefault()
        onChange(hit)
        e.currentTarget.querySelector<HTMLElement>(`[role="radio"][value="${hit}"]`)?.focus()
      }}
      {...nameOf({ label, field }, use(FieldContext))}
      style={style}
    >
      {options.map(([v, text, count, tone]) => (
        <RadioGroupItem key={v} value={v} data-tone={count == null ? tone : undefined}>
          {text}
          {count == null ? null : <b data-tone={tone}>{count}</b>}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  )
  return caption === undefined ? (
    group
  ) : (
    <span className="tf-seg-row">
      {group}
      <span className="tf-seg-row__caption" aria-live="polite">
        {caption}
      </span>
    </span>
  )
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  children,
  id,
}: {
  id?: string
  tabs: (T | [T, number | null])[]
  value: T
  onChange: (v: T) => void
  children?: ReactNode
}) {
  const nested = use(InsideTabs)
  useTitlePart('tab', value, !nested)
  const names = tabs.map((t) => (Array.isArray(t) ? t[0] : t))
  const current = String(names.indexOf(value))
  const strip = useRef<HTMLDivElement>(null)
  const more = useMoreRight(strip, names.length)
  useEffect(() => {
    const box = strip.current
    const on = box?.querySelector<HTMLElement>('[data-state="active"]')
    if (!box || !on) return
    if (on.offsetLeft < box.scrollLeft || on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2
  }, [current])

  return (
    <Root
      value={current}
      onValueChange={(i) => {
        const name = names[Number(i)]
        if (name !== undefined) onChange(name)
      }}
    >
      <TabsList ref={strip} data-edge={more ? '' : undefined}>
        {tabs.map((t, i) => {
          const [name, badge] = Array.isArray(t) ? t : [t, null]
          return (
            <TabsTrigger key={name} value={String(i)} {...(id ? { id: `${id}-tab-${i}`, 'aria-controls': `${id}-panel` } : {})}>
              {name}
              {badge ? <span className="tf-badge tf-badge--secondary">{badge}</span> : null}
            </TabsTrigger>
          )
        })}
      </TabsList>
      {children === undefined ? null : (
        <TabsContent key={current} value={current} className="animate-[tf-fade-in_200ms_var(--ease-out)]">
          <InsideTabs value>{children}</InsideTabs>
        </TabsContent>
      )}
    </Root>
  )
}

export function TabPanel({ id, index, children }: { id: string; index: number; children: ReactNode }) {
  return (
    <div key={index} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${index}`} className="animate-[tf-fade-in_200ms_var(--ease-out)]">
      <InsideTabs value>{children}</InsideTabs>
    </div>
  )
}
