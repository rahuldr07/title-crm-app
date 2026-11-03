import { useId } from 'react'
import { Chip } from '@/shared/ui/Chip'
import type { ScoreBand } from '@/domain/quality/quality'
import { Inline } from '@/shared/ui/Layout'
import { toneColor, toneText } from '@/shared/ui/style'

const SIZE = 172
const STROKE = 15
const C = SIZE / 2
const R = C - STROKE / 2 - 6
const LENGTH = 2 * Math.PI * R
const TICKS = 80

const tickClear = (i: number, pct: number) => {
  const deg = (i / TICKS) * 360
  const cap = ((STROKE / 2 + 2) / R) * (180 / Math.PI)
  return pct > 0 && deg <= pct * 3.6 + cap
}

function Bolt({ className }: { className: string }) {
  return (
    <svg width={16} height={22} viewBox="0 0 16 22" aria-hidden="true" className={className}>
      <path d="M9.6 0 0 12.6h6.3L5.2 22 16 8.6H9.4L9.6 0Z" fill="currentColor" />
    </svg>
  )
}

export function ScoreRing({ band, label }: { band: ScoreBand | null; label: string }) {
  const gradient = `ring${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const pct = band?.pct ?? 0
  const tone = band?.tone ?? 'ok'

  return (
    <div
      role="img"
      aria-label={label}
      className="relative"
      style={{ width: SIZE, height: SIZE }}
    >
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <defs>
          <linearGradient id={gradient} x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: `color-mix(in srgb, ${toneColor[tone]} 45%, white)` }} />
            <stop offset="1" style={{ stopColor: toneColor[tone] }} />
          </linearGradient>
        </defs>
        {Array.from({ length: TICKS }, (_, i) =>
          tickClear(i, pct) ? null : (
            <line
              key={i}
              x1={C}
              y1={C - R - STROKE / 2 + 3}
              x2={C}
              y2={C - R + STROKE / 2 - 3}
              stroke="var(--foreground)"
              strokeOpacity={0.22}
              strokeWidth={1.2}
              strokeLinecap="round"
              transform={`rotate(${(i / TICKS) * 360} ${C} ${C})`}
            />
          ),
        )}
        {pct > 0 ? (
          <circle
            cx={C}
            cy={C}
            r={R}
            fill="none"
            stroke={`url(#${gradient})`}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${(LENGTH * pct) / 100} ${LENGTH}`}
            transform={`rotate(-90 ${C} ${C})`}
            style={{
              filter: `drop-shadow(0 3px 6px color-mix(in srgb, ${toneColor[tone]} 35%, transparent))`,
            }}
          />
        ) : null}
      </svg>
      <Inline justify="center" gap={4} className="absolute inset-0 flex-col">
        <Bolt className={band ? (toneText[tone] ?? '') : ''} />
        <div
          className="text-display font-medium tracking-[-0.02em] tabular-nums leading-[1.1]"
        >
          {band ? `${band.pct}%` : '—'}
        </div>
        {band ? (
          <Chip kind={band.chip} plain>
            {band.label}
          </Chip>
        ) : null}
      </Inline>
    </div>
  )
}
