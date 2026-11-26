import { createContext, use, useEffect, useRef, type ReactNode } from 'react'
import { Tabs as Root, TabsContent, TabsList, TabsTrigger } from './primitives/tabs'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { useMoreRight } from '@/shared/hooks/useMoreRight'

const InsideTabs = createContext(false)

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  children,
  id,
}: {
  id?: string
  tabs: (T | [T, number | null, string?])[]
  value: T
  onChange: (v: T) => void
  children?: ReactNode
}) {
  const nested = use(InsideTabs)
  const names = tabs.map((t) => (Array.isArray(t) ? t[0] : t))
  const shownAs = (name: T) => tabs.map((t) => (Array.isArray(t) && t[0] === name ? t[2] : undefined)).find(Boolean) ?? name
  useTitlePart('tab', shownAs(value), !nested)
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
          const [name, badge, label] = Array.isArray(t) ? t : [t, null]
          return (
            <TabsTrigger key={name} value={String(i)} {...(id ? { id: `${id}-tab-${i}`, 'aria-controls': `${id}-panel` } : children === undefined ? { 'aria-controls': undefined } : {})}>
              {label ?? name}
              {badge ? <span className="tf-badge tf-badge--secondary">{badge}</span> : null}
            </TabsTrigger>
          )
        })}
      </TabsList>
      {children === undefined ? null : (
        <TabsContent key={current} value={current} className="animate-[tf-fade-in_var(--duration-medium)_var(--ease-out)]">
          <InsideTabs value>{children}</InsideTabs>
        </TabsContent>
      )}
    </Root>
  )
}

export function TabPanel({ id, index, children }: { id: string; index: number; children: ReactNode }) {
  return (
    <div key={index} id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${index}`} className="animate-[tf-fade-in_var(--duration-medium)_var(--ease-out)]">
      <InsideTabs value>{children}</InsideTabs>
    </div>
  )
}
