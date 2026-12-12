import { useState } from 'react'
import { Text as RNText, View } from 'react-native'
import Svg, { G, Path, Rect, Text as SvgText } from 'react-native-svg'
import { type StageTone, useTheme } from '@/theme'
import { familyFor } from '@/theme/tokens'

export type FlowRow = { client: string; dept: string; deptOrder: number; personId: string; person: string; tone: StageTone }

const OTHERS = 'Others'
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

function keep(names: string[], n: number) {
  const count = new Map<string, number>()
  for (const x of names) count.set(x, (count.get(x) ?? 0) + 1)
  const ranked = [...count].sort((a, b) => b[1] - a[1])
  return new Set(ranked.length > n + 1 ? ranked.slice(0, n).map(([x]) => x) : ranked.map(([x]) => x))
}

type Side = { key: string; name: string; value: number; y: number; h: number; tone: StageTone | null; rank: number }
type Bond = { s: Side; t: Side; v: number; tone: StageTone; sy: number; sw: number; ty: number; tw: number }

const UNIT = 11
const MIN = 30
const GAP = 8

function pair(items: { s: string; sName: string; sTone: StageTone | null; sRank: number; t: string; tName: string; tTone: StageTone | null; tRank: number; tone: StageTone }[]) {
  const left = new Map<string, Side>()
  const right = new Map<string, Side>()
  const bonds = new Map<string, Bond>()
  const at = (m: Map<string, Side>, key: string, name: string, tone: StageTone | null, rank: number) => {
    const was = m.get(key)
    if (was) return was
    const n: Side = { key, name, value: 0, y: 0, h: 0, tone, rank }
    m.set(key, n)
    return n
  }
  for (const it of items) {
    const s = at(left, it.s, it.sName, it.sTone, it.sRank)
    const t = at(right, it.t, it.tName, it.tTone, it.tRank)
    s.value += 1
    t.value += 1
    const id = `${it.s}>${it.t}`
    const b = bonds.get(id) ?? { s, t, v: 0, tone: it.tone, sy: 0, sw: 0, ty: 0, tw: 0 }
    b.v += 1
    bonds.set(id, b)
  }
  const order = (a: Side, b: Side) => (a.key === OTHERS ? 1 : 0) - (b.key === OTHERS ? 1 : 0) || a.rank - b.rank || b.value - a.value || a.name.localeCompare(b.name)
  const cols = [[...left.values()].sort(order), [...right.values()].sort(order)]
  const tall = (c: Side[]) => c.reduce((a, n) => a + Math.max(MIN, n.value * UNIT), 0) + GAP * Math.max(0, c.length - 1)
  const height = Math.max(...cols.map(tall))
  for (const c of cols) {
    let y = (height - tall(c)) / 2
    for (const n of c) {
      n.y = y
      n.h = Math.max(MIN, n.value * UNIT)
      y += n.h + GAP
    }
  }
  const bs = [...bonds.values()]
  for (const n of cols[0]) {
    let o = n.y
    for (const b of bs.filter((x) => x.s === n).sort((a, z) => a.t.y - z.t.y)) {
      b.sy = o
      b.sw = (b.v / n.value) * n.h
      o += b.sw
    }
  }
  for (const n of cols[1]) {
    let o = n.y
    for (const b of bs.filter((x) => x.t === n).sort((a, z) => a.s.y - z.s.y)) {
      b.ty = o
      b.tw = (b.v / n.value) * n.h
      o += b.tw
    }
  }
  return { cols, bonds: bs, height }
}

function Pair({ title, data }: { title: string; data: ReturnType<typeof pair> }) {
  const { c } = useTheme()
  const [width, setWidth] = useState(0)
  const nw = Math.min(156, Math.floor(width * 0.42))
  const chars = Math.max(6, Math.floor((nw - 34) / 6.6))
  const node = (n: Side, x: number, key: string) => {
    const fill = n.tone ? c.stage[n.tone].soft : c.surfaceMuted
    const ink = n.tone ? c.stage[n.tone].text : c.text
    const cy = n.y + n.h / 2
    return (
      <G key={key}>
        <Rect x={x} y={n.y} width={nw} height={n.h} rx={9} fill={fill} />
        {n.tone ? <Rect x={x} y={n.y + 6} width={3} height={n.h - 12} rx={1.5} fill={c.stage[n.tone].solid} /> : null}
        <SvgText x={x + 10} y={cy} dy={4} fontSize={12} fontFamily={familyFor('500')} fill={ink}>
          {short(n.name, chars)}
        </SvgText>
        <SvgText x={x + nw - 10} y={cy} dy={4} textAnchor="end" fontSize={12} fontFamily={familyFor('600')} fill={n.tone ? ink : c.textSecondary}>
          {String(n.value)}
        </SvgText>
      </G>
    )
  }
  const x0 = nw
  const x1 = width - nw
  const m = (x0 + x1) / 2
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {title.split('|').map((h) => (
          <Head key={h} text={h} />
        ))}
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: data.height }}>
        {width > 0 ? (
          <Svg width={width} height={data.height}>
            {data.bonds.map((b, i) => (
              <Path
                key={i}
                d={`M${x0},${b.sy} C${m},${b.sy} ${m},${b.ty} ${x1},${b.ty} L${x1},${b.ty + b.tw} C${m},${b.ty + b.tw} ${m},${b.sy + b.sw} ${x0},${b.sy + b.sw} Z`}
                fill={c.stage[b.tone].solid}
                fillOpacity={0.26}
              />
            ))}
            {data.cols[0].map((n) => node(n, 0, `l${n.key}`))}
            {data.cols[1].map((n) => node(n, width - nw, `r${n.key}`))}
          </Svg>
        ) : null}
      </View>
    </View>
  )
}

function Head({ text }: { text: string }) {
  const { c } = useTheme()
  return <RNText style={{ fontSize: 11, letterSpacing: 0.4, textTransform: 'uppercase', color: c.textMuted, fontFamily: familyFor('600') }}>{text}</RNText>
}

export function FlowPair({ rows }: { rows: FlowRow[] }) {
  const clients = keep(
    rows.map((r) => r.client),
    5,
  )
  const people = keep(
    rows.map((r) => r.personId),
    7,
  )
  const first = pair(
    rows.map((r) => {
      const k = clients.has(r.client) ? r.client : OTHERS
      return { s: k, sName: k, sTone: null, sRank: 0, t: r.dept, tName: r.dept, tTone: r.tone, tRank: r.deptOrder, tone: r.tone }
    }),
  )
  const second = pair(
    rows.map((r) => {
      const k = people.has(r.personId) ? r.personId : OTHERS
      return { s: r.dept, sName: r.dept, sTone: r.tone, sRank: r.deptOrder, t: k, tName: people.has(r.personId) ? r.person : OTHERS, tTone: null, tRank: 0, tone: r.tone }
    }),
  )
  return (
    <View style={{ gap: 18 }}>
      <Pair title="Clients|Departments" data={first} />
      <Pair title="Departments|People" data={second} />
    </View>
  )
}

const W_NODE = 168
const W_GAP = 120
const W_HEAD = 30

function wide(rows: FlowRow[]) {
  const cols: Map<string, Side>[] = [new Map(), new Map(), new Map()]
  const bonds = new Map<string, Bond & { from: number }>()
  const at = (col: number, key: string, name: string, tone: StageTone | null, rank: number) => {
    const m = cols[col]
    const was = m.get(key)
    if (was) return was
    const n: Side = { key, name, value: 0, y: 0, h: 0, tone, rank }
    m.set(key, n)
    return n
  }
  const bond = (from: number, s: Side, t: Side, tone: StageTone) => {
    const id = `${from}:${s.key}>${t.key}`
    const b = bonds.get(id) ?? { s, t, v: 0, tone, sy: 0, sw: 0, ty: 0, tw: 0, from }
    b.v += 1
    bonds.set(id, b)
  }
  for (const r of rows) {
    const cl = at(0, r.client, r.client, null, 0)
    const d = at(1, r.dept, r.dept, r.tone, r.deptOrder)
    const p = at(2, r.personId, r.person, null, 0)
    cl.value += 1
    d.value += 1
    p.value += 1
    bond(0, cl, d, r.tone)
    bond(1, d, p, r.tone)
  }
  const order = (a: Side, b: Side) => a.rank - b.rank || b.value - a.value || a.name.localeCompare(b.name)
  const list = cols.map((m) => [...m.values()].sort(order))
  const hOf = (n: Side) => Math.max(36, n.value * 16)
  const tall = (c: Side[]) => c.reduce((a, n) => a + hOf(n), 0) + 12 * Math.max(0, c.length - 1)
  const inner = Math.max(...list.map(tall), 120)
  for (const c of list) {
    let y = W_HEAD + (inner - tall(c)) / 2
    for (const n of c) {
      n.y = y
      n.h = hOf(n)
      y += n.h + 12
    }
  }
  const bs = [...bonds.values()]
  for (const c of list)
    for (const n of c) {
      let o = n.y
      for (const b of bs.filter((x) => x.s === n).sort((a, z) => a.t.y - z.t.y)) {
        b.sy = o
        b.sw = (b.v / n.value) * n.h
        o += b.sw
      }
      let i = n.y
      for (const b of bs.filter((x) => x.t === n).sort((a, z) => a.s.y - z.s.y)) {
        b.ty = i
        b.tw = (b.v / n.value) * n.h
        i += b.tw
      }
    }
  return { list, bonds: bs, width: W_NODE * 3 + W_GAP * 2, height: W_HEAD + inner + 8 }
}

export const wideSize = (rows: FlowRow[]) => {
  const w = wide(rows)
  return { width: w.width, height: w.height }
}

export function FlowWide({ rows }: { rows: FlowRow[] }) {
  const { c } = useTheme()
  const w = wide(rows)
  const xOf = (col: number) => col * (W_NODE + W_GAP)
  return (
    <Svg width={w.width} height={w.height}>
      {['Clients', 'Departments', 'People'].map((h, col) => (
        <SvgText key={h} x={xOf(col) + 2} y={14} fontSize={11} letterSpacing={0.6} fontFamily={familyFor('600')} fill={c.textMuted}>
          {h.toUpperCase()}
        </SvgText>
      ))}
      {w.bonds.map((b, i) => {
        const x0 = xOf(b.from) + W_NODE
        const x1 = xOf(b.from + 1)
        const m = (x0 + x1) / 2
        return <Path key={i} d={`M${x0},${b.sy} C${m},${b.sy} ${m},${b.ty} ${x1},${b.ty} L${x1},${b.ty + b.tw} C${m},${b.ty + b.tw} ${m},${b.sy + b.sw} ${x0},${b.sy + b.sw} Z`} fill={c.stage[b.tone].solid} fillOpacity={0.26} />
      })}
      {w.list.map((col, ci) =>
        col.map((n) => {
          const x = xOf(ci)
          const ink = n.tone ? c.stage[n.tone].text : c.text
          const cy = n.y + n.h / 2
          return (
            <G key={`${ci}${n.key}`}>
              <Rect x={x} y={n.y} width={W_NODE} height={n.h} rx={10} fill={n.tone ? c.stage[n.tone].soft : c.surfaceMuted} />
              {n.tone ? <Rect x={x} y={n.y + 7} width={3} height={n.h - 14} rx={1.5} fill={c.stage[n.tone].solid} /> : null}
              <SvgText x={x + 12} y={cy} dy={4.5} fontSize={13} fontFamily={familyFor('500')} fill={ink}>
                {short(n.name, 19)}
              </SvgText>
              <SvgText x={x + W_NODE - 12} y={cy} dy={4.5} textAnchor="end" fontSize={13} fontFamily={familyFor('600')} fill={n.tone ? ink : c.textSecondary}>
                {String(n.value)}
              </SvgText>
            </G>
          )
        }),
      )}
    </Svg>
  )
}
