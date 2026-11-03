import type { CSSProperties } from 'react'

export type ClassPart = string | false | null | undefined

export const cx = (...parts: ClassPart[]): string => parts.filter((p): p is string => !!p).join(' ')

export const inBar = 'w-auto min-w-[170px] max-[820px]:min-w-0 max-[820px]:flex-[1_1_190px] max-[560px]:basis-full'

export interface Space {
  margin?: number | string | undefined
  top?: number | undefined
  bottom?: number | undefined
}

const space = ({ margin, top, bottom }: Space): CSSProperties => ({
  ...(margin === undefined ? {} : { margin }),
  ...(top === undefined ? {} : { marginTop: top }),
  ...(bottom === undefined ? {} : { marginBottom: bottom }),
})

export const spaced = (s: Space, style?: CSSProperties): CSSProperties | undefined => {
  const out = { ...space(s), ...style }
  return Object.keys(out).length ? out : undefined
}

export type TextSize = 'mini' | 'eyebrow' | 'label' | 'small' | 'body' | 'lead'

const SIZE: Record<TextSize, string> = { mini: '2xs', eyebrow: 'xs', label: '13', small: '13', body: 'sm', lead: 'base' }

export const textStyle = (size: TextSize, s: Space = {}): CSSProperties => ({ fontSize: `var(--text-${SIZE[size]})`, ...space(s) })

export type Tone = 'ok' | 'warn' | 'bad' | 'gr'

export const toneText: Record<Tone, string | undefined> = { ok: 'text-success-strong', warn: 'text-warning-strong', bad: 'text-destructive-strong', gr: undefined }

export const toneColor: Record<Exclude<Tone, 'gr'>, string> = { ok: 'var(--success-strong)', warn: 'var(--warning-strong)', bad: 'var(--destructive-strong)' }
