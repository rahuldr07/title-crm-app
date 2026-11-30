import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const NOT_SHOWN = new Set(['UiProvider', 'ErrorBoundary', 'RequireCap', 'ServerScreen', 'NotFoundRecord', 'Checkin', 'WorkButton', 'WorkDesk', 'StatsPanel', 'Palette', 'ConfirmDialog', 'ModalGuard', 'DialogTop', 'SectionLevel', 'AutoTip'])

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full.slice(ROOT.length + 1))
  }
  return out
}

const read = (f: string) => readFileSync(join(ROOT, f), 'utf8')
const isGallery = (f: string) => f === 'src/app/Gallery.tsx' || f.startsWith('src/app/sheet/')

const exported = walk(join(ROOT, 'src/shared/ui'))
  .filter((f) => f.endsWith('.tsx') && !f.includes('/primitives/'))
  .flatMap((f) => [...read(f).matchAll(/^export (?:default )?(?:function|const|class) ([A-Z][a-z]\w*)/gm)].map((m) => m[1]!))

const imported = (files: string[]) =>
  new Set(
    files.flatMap((f) =>
      [...read(f).matchAll(/import (\w+)?,? ?(?:\{([^}]*)\})? from '@\/shared\/ui\/[^']+'/g)].flatMap((m) => [m[1] ?? '', ...(m[2] ?? '').split(',').map((s) => s.trim().replace(/^type /, '').split(' as ')[0]!)]).concat(
        [...read(f).matchAll(/const (\w+) = lazy\(\(\) => import\('@\/shared\/ui\//g)].map((m) => m[1]!),
      ),
    ),
  )

const app = walk(join(ROOT, 'src')).filter((f) => !f.startsWith('src/shared/'))
const composed = imported(app.filter((f) => !isGallery(f)))
const shown = imported(app.filter(isGallery))

describe('the gallery', () => {
  it('shows every shared piece a screen composes', () => {
    expect(exported.length).toBeGreaterThan(50)
    expect(exported.filter((x) => composed.has(x) && !shown.has(x) && !NOT_SHOWN.has(x))).toEqual([])
  })

  it('names in NOT_SHOWN only what a screen composes and the gallery does not show', () => {
    expect([...NOT_SHOWN].filter((x) => !exported.includes(x) || !composed.has(x) || shown.has(x))).toEqual([])
  })
})
