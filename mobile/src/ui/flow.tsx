import { useState } from 'react'
import { View } from 'react-native'
import Svg, { G, Path, Rect, Text as SvgText, TSpan } from 'react-native-svg'
import { type StageTone, useTheme } from '@/theme'
import { familyFor } from '@/theme/tokens'

export type FlowRow = { client: string; dept: string; deptOrder: number; personId: string; person: string; tone: StageTone }

type Node = { col: number; key: string; name: string; value: number; y: number; h: number; rank: number; tone: StageTone }
type Link = { s: Node; t: Node; v: number; sy: number; ty: number }

const OTHERS = 'Others'
const PAD = 12
const BAR = 6
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

function keep(names: string[], n: number) {
  const count = new Map<string, number>()
  for (const x of names) count.set(x, (count.get(x) ?? 0) + 1)
  const ranked = [...count].sort((a, b) => b[1] - a[1])
  return new Set(ranked.length > n + 1 ? ranked.slice(0, n).map(([x]) => x) : ranked.map(([x]) => x))
}

function layout(rows: FlowRow[], height: number, full: boolean) {
  const clients = keep(
    rows.map((r) => r.client),
    full ? 40 : 5,
  )
  const people = keep(
    rows.map((r) => r.personId),
    full ? 60 : 7,
  )
  const nodes = new Map<string, Node>()
  const node = (col: number, key: string, name: string, rank: number, tone: StageTone = 'hold') => {
    const id = `${col}:${key}`
    const was = nodes.get(id)
    if (was) return was
    const n: Node = { col, key, name, value: 0, y: 0, h: 0, rank, tone }
    nodes.set(id, n)
    return n
  }
  const links = new Map<string, Link>()
  const add = (s: Node, t: Node) => {
    const id = `${s.col}:${s.key}>${t.key}`
    const l = links.get(id) ?? { s, t, v: 0, sy: 0, ty: 0 }
    l.v += 1
    links.set(id, l)
  }
  for (const r of rows) {
    const d = node(1, r.dept, r.dept, r.deptOrder, r.tone)
    const c = clients.has(r.client) ? node(0, r.client, r.client, 0) : node(0, OTHERS, OTHERS, 0)
    const p = people.has(r.personId) ? node(2, r.personId, r.person, 0) : node(2, OTHERS, OTHERS, 0)
    add(c, d)
    add(d, p)
  }
  const all = [...nodes.values()]
  const ls = [...links.values()]
  for (const n of all) n.value = Math.max(ls.filter((l) => l.s === n).reduce((a, l) => a + l.v, 0), ls.filter((l) => l.t === n).reduce((a, l) => a + l.v, 0))
  for (const n of all.filter((x) => x.col === 2)) {
    const into = ls.filter((l) => l.t === n).sort((a, b) => b.v - a.v)[0]
    n.rank = into ? into.s.rank : 0
    n.tone = into ? into.s.tone : 'hold'
  }
  const cols = [0, 1, 2].map((col) =>
    all
      .filter((n) => n.col === col)
      .sort((a, b) => (a.key === OTHERS ? 1 : 0) - (b.key === OTHERS ? 1 : 0) || a.rank - b.rank || b.value - a.value || a.name.localeCompare(b.name)),
  )
  const k = Math.min(...cols.filter((c) => c.length).map((c) => (height - PAD * (c.length - 1)) / c.reduce((a, n) => a + n.value, 0)))
  for (const c of cols) {
    const total = c.reduce((a, n) => a + n.value * k, 0) + PAD * (c.length - 1)
    let y = (height - total) / 2
    for (const n of c) {
      n.y = y
      n.h = Math.max(n.value * k, 2)
      y += n.h + PAD
    }
  }
  for (const n of all) {
    let o = n.y
    for (const l of ls.filter((x) => x.s === n).sort((a, b) => a.t.y - b.t.y)) {
      l.sy = o
      o += l.v * k
    }
    let i = n.y
    for (const l of ls.filter((x) => x.t === n).sort((a, b) => a.s.y - b.s.y)) {
      l.ty = i
      i += l.v * k
    }
  }
  return { cols, links: ls, k }
}

function band(x0: number, x1: number, sy: number, ty: number, w: number) {
  const m = (x0 + x1) / 2
  return `M${x0},${sy} C${m},${sy} ${m},${ty} ${x1},${ty} L${x1},${ty + w} C${m},${ty + w} ${m},${sy + w} ${x0},${sy + w} Z`
}

export const flowSize = (rows: FlowRow[]) => Math.max(new Set(rows.map((r) => r.client)).size, new Set(rows.map((r) => r.personId)).size, new Set(rows.map((r) => r.dept)).size)

export function FlowChart({ rows, size }: { rows: FlowRow[]; size?: { width: number; height: number } }) {
  const { c } = useTheme()
  const [measured, setWidth] = useState(0)
  const full = !!size
  const width = size?.width ?? measured
  const height = size?.height ?? Math.max(180, Math.min(9, flowSize(rows)) * 30)
  const PILL = full ? 136 : 92
  const fs = full ? 14 : 11
  const { cols, links, k } = layout(rows, height, full)
  const mid = width / 2
  const xOf = (col: number) => (col === 0 ? 0 : col === 1 ? mid - PILL / 2 : width - BAR)
  const right = (col: number) => (col === 1 ? mid + PILL / 2 : xOf(col) + BAR)
  const gap = mid - PILL / 2 - BAR
  const chars = full ? 60 : Math.max(6, Math.floor((gap - 22) / 6.4))
  const font = familyFor('500')
  const label = (x: number, y: number, anchor: 'start' | 'end', name: string, n: number, key: string) => (
    <G key={key}>
      {[true, false].map((halo) => (
        <SvgText key={String(halo)} x={x} y={y} dy={4} textAnchor={anchor} fontSize={fs} fontFamily={font} fill={halo ? c.surface : c.text} stroke={halo ? c.surface : undefined} strokeWidth={halo ? 3 : 0} strokeLinejoin="round">
          {short(name, chars)}
          <TSpan fill={halo ? c.surface : c.textSecondary}>{` ${n}`}</TSpan>
        </SvgText>
      ))}
    </G>
  )
  return (
    <View onLayout={(e) => !full && setWidth(e.nativeEvent.layout.width)} style={{ height, width: full ? width : undefined }} accessibilityLabel="Flow of stages from clients to departments to people">
      {width > 0 ? (
        <Svg width={width} height={height}>
          {links.map((l, i) => (
            <Path key={i} d={band(right(l.s.col), xOf(l.t.col), l.sy, l.ty, l.v * k)} fill={c.stage[l.s.col === 1 ? l.s.tone : l.t.tone].solid} fillOpacity={0.22} />
          ))}
          {cols[0]?.map((n) => (
            <Rect key={`c${n.key}`} x={0} y={n.y} width={BAR} height={n.h} rx={2} fill={c.textMuted} />
          ))}
          {cols[2]?.map((n) => (
            <Rect key={`p${n.key}`} x={width - BAR} y={n.y} width={BAR} height={n.h} rx={2} fill={c.stage[n.tone].solid} />
          ))}
          {cols[1]?.map((n) => (
            <G key={`d${n.key}`}>
              <Rect x={mid - PILL / 2} y={n.y + n.h / 2 - Math.max(n.h, fs + 8) / 2} width={PILL} height={Math.max(n.h, fs + 8)} rx={Math.min(8, Math.max(n.h, fs + 8) / 2)} fill={c.stage[n.tone].soft} stroke={c.stage[n.tone].solid} strokeWidth={1.5} />
              <SvgText x={mid} y={n.y + n.h / 2} dy={4} textAnchor="middle" fontSize={fs} fontFamily={familyFor('600')} fill={c.stage[n.tone].text}>
                {`${short(n.name, full ? 30 : 12)} ${n.value}`}
              </SvgText>
            </G>
          ))}
          {cols[0]?.map((n) => label(BAR + 6, n.y + n.h / 2, 'start', n.name, n.value, `cl${n.key}`))}
          {cols[2]?.map((n) => label(width - BAR - 6, n.y + n.h / 2, 'end', n.name, n.value, `pl${n.key}`))}
        </Svg>
      ) : null}
    </View>
  )
}
